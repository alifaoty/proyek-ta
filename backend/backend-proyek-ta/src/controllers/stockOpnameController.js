const db = require('../config/database');
const { logAudit } = require('../utils/auditLogger');
const { generateOpnameCode } = require('../utils/codeGenerator');
const { HttpError, fail, getActorId, handleControllerError } = require('../utils/httpHelper');
const { isNonNegInt, isPositiveInt } = require('../utils/validators');

const VALID_STATUSES = ['pending', 'approved', 'rejected'];

const OPNAME_BASE_SELECT = `SELECT
         so.id,
         so.opname_code,
         so.product_id,
         p.code AS product_code,
         p.name AS product_name,
         p.category,
         p.ring_size,
         so.system_stock,
         so.physical_stock,
         (so.physical_stock - so.system_stock) AS difference,
         so.notes,
         so.status,
         so.checked_by,
         u1.name AS checked_by_name,
         so.approved_by,
         u2.name AS approved_by_name,
         so.approval_notes,
         so.approved_at,
         so.created_at
       FROM stock_opnames so
       JOIN products p ON so.product_id = p.id
       JOIN users u1 ON so.checked_by = u1.id
       LEFT JOIN users u2 ON so.approved_by = u2.id`;

const formatOpnameRow = (row) => ({
  ...row,
  system_stock: Number(row.system_stock),
  physical_stock: Number(row.physical_stock),
  difference: Number(row.difference),
});

const handleError = (res, error, label) =>
  handleControllerError(res, error, label, {
    dupMessage: 'Kode pengajuan stok opname sudah terdaftar, silakan ulangi.',
    defaultMessage: 'Terjadi kesalahan internal server.',
  });

// POST /api/stock-opnames — Pencatatan Hitung Fisik Opname (Role: Admin & Owner)
const createOpname = async (req, res) => {
  const userId = getActorId(req);
  if (!userId) return fail(res, 401, 'Identitas pengguna tidak terdeteksi.');

  const body = req.body || {};
  const { product_id, physical_stock } = body;
  const notes = typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null;

  if (!isPositiveInt(product_id)) {
    return fail(res, 400, 'Produk wajib dipilih.');
  }
  if (!isNonNegInt(physical_stock)) {
    return fail(
      res,
      400,
      'Stok fisik wajib berupa bilangan bulat 0 atau lebih (tidak boleh negatif).'
    );
  }

  const productId = Number(product_id);
  const physicalStock = Number(physical_stock);

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [prodRows] = await conn.execute(
      'SELECT id, name, current_stock FROM products WHERE id = ? FOR UPDATE',
      [productId]
    );
    if (prodRows.length === 0) {
      throw new HttpError(404, 'Produk tidak ditemukan.');
    }

    const [pendingRows] = await conn.execute(
      "SELECT id FROM stock_opnames WHERE product_id = ? AND status = 'pending' LIMIT 1 FOR UPDATE",
      [productId]
    );
    if (pendingRows.length > 0) {
      throw new HttpError(
        409,
        'Masih terdapat pengajuan stok opname berstatus pending untuk produk ini.'
      );
    }

    const product = prodRows[0];
    const systemStock = Number(product.current_stock);
    const difference = Number(physicalStock) - Number(systemStock);
    const opnameCode = generateOpnameCode();

    const [insertResult] = await conn.execute(
      `INSERT INTO stock_opnames
        (opname_code, product_id, system_stock, physical_stock, notes, status, checked_by)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
      [opnameCode, productId, systemStock, physicalStock, notes, Number(userId)]
    );

    const opnameId = insertResult.insertId;

    await logAudit(
      {
        userId: Number(userId),
        action: 'SUBMIT_STOCK_OPNAME',
        endpoint: '/api/stock-opnames',
        description: `Pengajuan stok opname ${opnameCode} untuk ${product.name} (Sistem: ${systemStock}, Fisik: ${physicalStock}, Selisih: ${difference})`,
      },
      conn
    );

    await conn.commit();

    return res.status(201).json({
      success: true,
      message:
        'Hasil perhitungan fisik stok opname berhasil diajukan dan menunggu persetujuan Owner.',
      data: {
        id: opnameId,
        opname_code: opnameCode,
        product_id: productId,
        system_stock: systemStock,
        physical_stock: physicalStock,
        difference,
        status: 'pending',
      },
    });
  } catch (error) {
    await conn.rollback();
    return handleError(res, error, 'createOpname');
  } finally {
    conn.release();
  }
};

// PATCH /api/stock-opnames/:id/approve — Persetujuan Adjustment Opname (Role: Owner Eksklusif)
const approveOpname = async (req, res) => {
  const userId = getActorId(req);
  if (!userId) return fail(res, 401, 'Identitas pengguna tidak terdeteksi.');

  const { id } = req.params;
  if (!isPositiveInt(id)) {
    return fail(res, 404, 'Data pengajuan stok opname tidak ditemukan.');
  }

  const body = req.body || {};
  const approval_notes =
    typeof body.approval_notes === 'string'
      ? body.approval_notes.trim()
      : typeof body.owner_notes === 'string'
        ? body.owner_notes.trim()
        : '';

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Kunci baris opname
    const [opnameRows] = await conn.execute(
      'SELECT * FROM stock_opnames WHERE id = ? FOR UPDATE',
      [Number(id)]
    );
    if (opnameRows.length === 0) {
      throw new HttpError(404, 'Data pengajuan stok opname tidak ditemukan.');
    }

    const opname = opnameRows[0];
    if (opname.status !== 'pending') {
      throw new HttpError(400, 'Pengajuan stok opname ini sudah diproses sebelumnya.');
    }

    // 2. Kunci baris produk & cegah stale stock overwrite jika stok berubah di tengah jalan
    const productId = Number(opname.product_id);
    const [prodRows] = await conn.execute(
      'SELECT id, name, current_stock FROM products WHERE id = ? FOR UPDATE',
      [productId]
    );
    if (prodRows.length === 0) {
      throw new HttpError(404, 'Produk terkait pengajuan stok opname tidak ditemukan.');
    }

    const product = prodRows[0];
    if (Number(product.current_stock) !== Number(opname.system_stock)) {
      throw new HttpError(
        409,
        'Stok sistem telah berubah sejak opname diajukan. Silakan tolak pengajuan ini dan lakukan hitung ulang.'
      );
    }

    // Pastikan seluruh nilai numerik & string terdefinisi (tidak ada undefined)
    const systemStock = Number(opname.system_stock);
    const physicalStock = Number(opname.physical_stock ?? 0);
    const difference =
      opname.difference !== undefined && opname.difference !== null
        ? Number(opname.difference)
        : physicalStock - systemStock;
    const referenceCode = String(opname.opname_code || `OPN-${opname.id}`);
    const mutationNotes = `[APPROVAL OPNAME] ${approval_notes || ''}`.trim().slice(0, 255);
    const actorUserId = Number(userId);

    // 3. Perbarui stok master produk mengikuti hasil hitung fisik opname
    await conn.execute('UPDATE products SET current_stock = ? WHERE id = ?', [
      physicalStock,
      productId,
    ]);

    // 4. Masukkan catatan mutasi ke tabel stock_mutation_logs
    try {
      await conn.execute(
        `INSERT INTO stock_mutation_logs
          (product_id, mutation_type, reference_code, quantity_change, stock_after, notes, user_id)
         VALUES (?, 'penyesuaian', ?, ?, ?, ?, ?)`,
        [
          productId,
          referenceCode,
          difference,
          physicalStock,
          mutationNotes,
          actorUserId,
        ]
      );
    } catch (mutErr) {
      // Fallback jika skema ENUM database masih menggunakan nama 'adjustment_opname'
      if (
        mutErr.code === 'WARN_DATA_TRUNCATED' ||
        mutErr.code === 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD' ||
        mutErr.errno === 1265
      ) {
        await conn.execute(
          `INSERT INTO stock_mutation_logs
            (product_id, mutation_type, reference_code, quantity_change, stock_after, notes, user_id)
           VALUES (?, 'adjustment_opname', ?, ?, ?, ?, ?)`,
          [
            productId,
            referenceCode,
            difference,
            physicalStock,
            mutationNotes,
            actorUserId,
          ]
        );
      } else {
        throw mutErr;
      }
    }

    // 5. Update status tabel stock_opnames menjadi approved
    await conn.execute(
      `UPDATE stock_opnames
       SET status = 'approved', approved_by = ?, approval_notes = ?, approved_at = NOW()
       WHERE id = ?`,
      [actorUserId, approval_notes || null, Number(id)]
    );

    // 6. Catat aksi ke audit_trails
    await logAudit(
      {
        userId: actorUserId,
        action: 'APPROVE_STOCK_OPNAME',
        endpoint: `/api/stock-opnames/${id}/approve`,
        description: `Menyetujui penyesuaian stok opname ${referenceCode}: stok sistem ${systemStock} -> fisik ${physicalStock} (selisih ${difference})`,
      },
      conn
    );

    await conn.commit();

    return res.status(200).json({
      success: true,
      message: 'Penyesuaian stok opname berhasil disetujui dan saldo inventori telah diperbarui.',
      data: {
        id: Number(id),
        opname_code: referenceCode,
        status: 'approved',
        previous_stock: systemStock,
        updated_stock: physicalStock,
        difference,
      },
    });
  } catch (error) {
    await conn.rollback();
    return handleError(res, error, 'approveOpname');
  } finally {
    conn.release();
  }
};

// PATCH /api/stock-opnames/:id/reject — Penolakan Adjustment Opname (Role: Owner Eksklusif)
const rejectOpname = async (req, res) => {
  const userId = getActorId(req);
  if (!userId) return fail(res, 401, 'Identitas pengguna tidak terdeteksi.');

  const { id } = req.params;
  if (!isPositiveInt(id)) {
    return fail(res, 404, 'Data pengajuan stok opname tidak ditemukan.');
  }

  const body = req.body || {};
  const rawNotes = body.approval_notes ?? body.owner_notes ?? '';
  const approvalNotes = typeof rawNotes === 'string' ? rawNotes.trim() : '';

  if (!approvalNotes) {
    return fail(res, 400, 'Alasan penolakan (approval_notes) wajib diisi.');
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [opnameRows] = await conn.execute(
      'SELECT * FROM stock_opnames WHERE id = ? FOR UPDATE',
      [Number(id)]
    );
    if (opnameRows.length === 0) {
      throw new HttpError(404, 'Data pengajuan stok opname tidak ditemukan.');
    }

    const opname = opnameRows[0];
    if (opname.status !== 'pending') {
      throw new HttpError(400, 'Pengajuan stok opname ini sudah diproses sebelumnya.');
    }

    const actorUserId = Number(userId);

    // Update status menjadi rejected tanpa mengubah products.current_stock & tanpa stock_mutation_logs
    await conn.execute(
      `UPDATE stock_opnames
       SET status = 'rejected', approved_by = ?, approval_notes = ?, approved_at = NOW()
       WHERE id = ?`,
      [actorUserId, approvalNotes, Number(id)]
    );

    await logAudit(
      {
        userId: actorUserId,
        action: 'REJECT_STOCK_OPNAME',
        endpoint: `/api/stock-opnames/${id}/reject`,
        description: `Menolak pengajuan stok opname ${opname.opname_code}. Alasan: ${approvalNotes}`,
      },
      conn
    );

    await conn.commit();

    return res.status(200).json({
      success: true,
      message: 'Pengajuan penyesuaian stok opname telah ditolak oleh Owner.',
      data: {
        id: Number(id),
        status: 'rejected',
      },
    });
  } catch (error) {
    await conn.rollback();
    return handleError(res, error, 'rejectOpname');
  } finally {
    conn.release();
  }
};

// GET /api/stock-opnames — Daftar Riwayat Pengajuan Stok Opname (Role: Admin & Owner)
const getOpnames = async (req, res) => {
  try {
    const { status, product_id } = req.query;
    const actorId = getActorId(req);
    const actorRole = req.user?.role;
    const where = [];
    const params = [];

    // Pengendalian internal: Admin hanya dapat melihat riwayat pengajuan stok opname miliknya sendiri
    if (actorRole === 'admin') {
      where.push('so.checked_by = ?');
      params.push(Number(actorId));
    }

    if (status !== undefined && status !== '') {
      if (!VALID_STATUSES.includes(status)) {
        return fail(
          res,
          400,
          "Filter status tidak valid. Gunakan 'pending', 'approved', atau 'rejected'."
        );
      }
      where.push('so.status = ?');
      params.push(status);
    }

    if (product_id !== undefined && product_id !== '') {
      if (!isPositiveInt(product_id)) {
        return fail(res, 400, 'Filter product_id tidak valid.');
      }
      where.push('so.product_id = ?');
      params.push(Number(product_id));
    }

    let limit = 50;
    if (req.query.limit !== undefined && req.query.limit !== '') {
      if (!isPositiveInt(req.query.limit)) {
        return fail(res, 400, 'Parameter limit harus bilangan bulat positif.');
      }
      limit = Math.min(Number(req.query.limit), 500);
    }

    const [rows] = await db.query(
      `${OPNAME_BASE_SELECT}
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY so.id DESC
       LIMIT ?`,
      [...params, limit]
    );

    const data = rows.map(formatOpnameRow);

    return res.status(200).json({
      success: true,
      message: 'Daftar data stok opname berhasil diambil.',
      data,
    });
  } catch (error) {
    return handleError(res, error, 'getOpnames');
  }
};

// GET /api/stock-opnames/:id — Detail Pengajuan Stok Opname (Role: Admin & Owner)
const getOpnameById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isPositiveInt(id)) {
      return fail(res, 404, 'Data pengajuan stok opname tidak ditemukan.');
    }

    const [rows] = await db.execute(
      `${OPNAME_BASE_SELECT}
       WHERE so.id = ?
       LIMIT 1`,
      [Number(id)]
    );

    if (rows.length === 0) {
      return fail(res, 404, 'Data pengajuan stok opname tidak ditemukan.');
    }

    const opname = rows[0];
    if (
      req.user?.role === 'admin' &&
      Number(opname.checked_by) !== Number(getActorId(req))
    ) {
      return fail(res, 403, 'Anda tidak memiliki akses ke dokumen opname ini.');
    }

    return res.status(200).json({
      success: true,
      message: 'Detail pengajuan stok opname berhasil diambil.',
      data: formatOpnameRow(opname),
    });
  } catch (error) {
    return handleError(res, error, 'getOpnameById');
  }
};

module.exports = {
  createOpname,
  approveOpname,
  rejectOpname,
  getOpnames,
  getOpnameById,
};