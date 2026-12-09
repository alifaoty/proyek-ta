const db = require('../config/database');
const {
  insertPendingPosItems,
  preparePosItems,
  processPosItemsAndStock,
  settleDigitalTransaction,
} = require('../services/transactionService');
const { createXenditInvoice } = require('../services/xenditService');
const { logAudit } = require('../utils/auditLogger');
const { generateInvoiceCode } = require('../utils/codeGenerator');
const { formatIdr } = require('../utils/formatters');
const { HttpError, fail, getActorId, handleControllerError } = require('../utils/httpHelper');
const { isNonNegNumber, isPositiveInt } = require('../utils/validators');

const PAYMENT_METHODS = ['cash', 'qris', 'va'];
const PAYMENT_STATUSES = ['pending', 'settlement', 'expire', 'cancel'];

/**
 * Validasi daftar item keranjang belanja POS.
 * Catatan: unit_price dari klien diabaikan saat perhitungan harga (diambil dari DB),
 * namun bila dikirim tetap divalidasi tipenya agar payload rusak ditolak lebih awal.
 */
const validateItems = (items) => {
  if (!Array.isArray(items) || items.length === 0) {
    return 'Keranjang belanja minimal harus berisi 1 item produk.';
  }
  for (const [idx, item] of items.entries()) {
    if (!item || !isPositiveInt(item.product_id)) {
      return `Item ke-${idx + 1}: ID produk tidak valid.`;
    }
    if (!isPositiveInt(item.quantity)) {
      return `Item ke-${idx + 1}: kuantitas harus bilangan bulat lebih dari 0.`;
    }
    if (item.unit_price !== undefined && !isNonNegNumber(item.unit_price)) {
      return `Item ke-${idx + 1}: harga satuan tidak boleh negatif.`;
    }
  }
  return null;
};

const handleError = (res, error, label) =>
  handleControllerError(res, error, label, {
    dupMessage: 'Kode invoice sudah terdaftar, silakan ulangi.',
  });

// POST /api/transactions (Pembayaran Tunai / Cash)
const createCashTransaction = async (req, res) => {
  const cashierId = getActorId(req);
  if (!cashierId) return fail(res, 401, 'Identitas kasir tidak terdeteksi.');

  const body = req.body || {};
  const items = body.items;
  const rawDiscount =
    body.discount === undefined || body.discount === null || body.discount === ''
      ? 0
      : body.discount;

  const itemsError = validateItems(items);
  if (itemsError) return fail(res, 400, itemsError);
  if (!isNonNegNumber(rawDiscount)) {
    return fail(res, 400, 'Nominal diskon tidak boleh negatif.');
  }
  if (!isNonNegNumber(body.paid_amount)) {
    return fail(res, 400, 'Nominal uang pembayaran tunai wajib diisi.');
  }

  const discount = Number(rawDiscount);
  const paidAmount = Number(body.paid_amount);

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const { subtotal, preparedItems } = await preparePosItems(conn, items);

    if (discount < 0) {
      throw new HttpError(400, 'Nominal diskon tidak boleh negatif.');
    }
    if (discount > subtotal) {
      throw new HttpError(400, 'Diskon tidak boleh melebihi subtotal belanja.');
    }

    const grandTotal = subtotal - discount;

    if (paidAmount < grandTotal) {
      throw new HttpError(400, 'Uang pembayaran tunai kurang dari total belanja.');
    }

    const changeAmount = paidAmount - grandTotal;
    const invoiceCode = generateInvoiceCode();

    const [headerResult] = await conn.execute(
      `INSERT INTO transactions
        (invoice_code, subtotal, discount, grand_total, payment_method, payment_status, paid_at, cashier_id)
       VALUES (?, ?, ?, ?, 'cash', 'settlement', NOW(), ?)`,
      [invoiceCode, subtotal, discount, grandTotal, cashierId]
    );
    const transactionId = headerResult.insertId;

    await processPosItemsAndStock(conn, {
      preparedItems,
      transactionId,
      invoiceCode,
      cashierId,
      mutationNotePrefix: 'Penjualan Kasir POS',
    });

    await logAudit(
      {
        userId: cashierId,
        action: 'POS_CASH_TRANSACTION',
        endpoint: 'POST /api/transactions',
        description: `Transaksi penjualan tunai ${invoiceCode} sebesar Rp ${formatIdr(grandTotal)}`,
      },
      conn
    );

    await conn.commit();

    return res.status(201).json({
      success: true,
      message: 'Transaksi penjualan tunai berhasil diproses.',
      data: {
        id: transactionId,
        transaction_id: transactionId,
        invoice_code: invoiceCode,
        subtotal,
        discount,
        grand_total: grandTotal,
        paid_amount: paidAmount,
        change_amount: changeAmount,
        payment_method: 'cash',
        payment_status: 'settlement',
      },
    });
  } catch (error) {
    console.error(' --- Error Asli Transaksi --- ', error);
    await conn.rollback();
    return handleError(res, error, 'createCashTransaction');
  } finally {
    conn.release();
  }
};

// POST /api/transactions/charge-qris (Tagihan Pembayaran Non-Tunai via Xendit Invoices)
const createQrisTransaction = async (req, res) => {
  const cashierId = getActorId(req);
  if (!cashierId) return fail(res, 401, 'Identitas kasir tidak terdeteksi.');

  const body = req.body || {};
  const items = body.items;
  const rawDiscount =
    body.discount === undefined || body.discount === null || body.discount === ''
      ? 0
      : body.discount;

  const itemsError = validateItems(items);
  if (itemsError) return fail(res, 400, itemsError);
  if (!isNonNegNumber(rawDiscount)) {
    return fail(res, 400, 'Nominal diskon tidak boleh negatif.');
  }

  const discount = Number(rawDiscount);

  let transactionId;
  let invoiceCode;
  let subtotal;
  let grandTotal;

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const prepared = await preparePosItems(conn, items);
    subtotal = prepared.subtotal;

    if (discount < 0) {
      throw new HttpError(400, 'Nominal diskon tidak boleh negatif.');
    }
    if (discount > subtotal) {
      throw new HttpError(400, 'Diskon tidak boleh melebihi subtotal belanja.');
    }

    grandTotal = subtotal - discount;
    invoiceCode = generateInvoiceCode();

    const [headerResult] = await conn.execute(
      `INSERT INTO transactions
        (invoice_code, subtotal, discount, grand_total, payment_method, payment_status, paid_at, cashier_id)
       VALUES (?, ?, ?, ?, 'qris', 'pending', NULL, ?)`,
      [invoiceCode, subtotal, discount, grandTotal, cashierId]
    );
    transactionId = headerResult.insertId;

    // Simpan detail item beserta HPP & harga jual DB tanpa memotong stok sebelum lunas
    await insertPendingPosItems(conn, {
      preparedItems: prepared.preparedItems,
      transactionId,
    });

    await logAudit(
      {
        userId: cashierId,
        action: 'POS_QRIS_TRANSACTION',
        endpoint: 'POST /api/transactions/charge-qris',
        description: `Tagihan pembayaran non-tunai diterbitkan ${invoiceCode} sebesar Rp ${formatIdr(grandTotal)}`,
      },
      conn
    );

    await conn.commit();
  } catch (error) {
    await conn.rollback();
    return handleError(res, error, 'createQrisTransaction');
  } finally {
    conn.release();
  }

  try {
    const { xenditInvoiceId, invoiceUrl } = await createXenditInvoice({
      invoiceCode,
      amount: grandTotal,
      description: `Pembayaran Transaksi POS ${invoiceCode}`,
    });

    await db.execute(
      'UPDATE transactions SET payment_reference_id = ? WHERE id = ?',
      [xenditInvoiceId, transactionId]
    );

    return res.status(201).json({
      success: true,
      message: 'Tagihan QRIS berhasil diterbitkan. Menunggu pembayaran.',
      data: {
        id: transactionId,
        transaction_id: transactionId,
        invoice_code: invoiceCode,
        subtotal,
        discount,
        grand_total: grandTotal,
        payment_method: 'qris',
        payment_status: 'pending',
        payment_reference_id: xenditInvoiceId,
        invoice_url: invoiceUrl,
      },
    });
  } catch (error) {
    return handleError(res, error, 'createQrisTransaction');
  }
};

// GET /api/transactions/:invoice_code/status (Cek Status Pembayaran Non-Tunai)
const getTransactionStatus = async (req, res) => {
  try {
    const invoiceCode = typeof req.params.invoice_code === 'string'
      ? req.params.invoice_code.trim()
      : '';

    if (!invoiceCode) {
      return fail(res, 400, 'Kode invoice wajib diisi.');
    }

    const [rows] = await db.execute(
      `SELECT
         t.id,
         t.invoice_code,
         t.subtotal,
         t.discount,
         t.grand_total,
         t.payment_method,
         t.payment_status,
         t.payment_reference_id,
         t.paid_at,
         u.name AS cashier_name,
         t.created_at,
         t.updated_at
       FROM transactions t
       JOIN users u ON t.cashier_id = u.id
       WHERE t.invoice_code = ?
       LIMIT 1`,
      [invoiceCode]
    );

    if (rows.length === 0) {
      return fail(res, 404, 'Transaksi tidak ditemukan.');
    }

    const row = rows[0];
    return res.status(200).json({
      success: true,
      message: 'Status pembayaran transaksi berhasil diambil.',
      data: {
        id: row.id,
        transaction_id: row.id,
        invoice_code: row.invoice_code,
        subtotal: Number(row.subtotal),
        discount: Number(row.discount),
        grand_total: Number(row.grand_total),
        payment_method: row.payment_method,
        payment_status: row.payment_status,
        payment_reference_id: row.payment_reference_id,
        paid_at: row.paid_at,
        cashier_name: row.cashier_name,
        created_at: row.created_at,
        updated_at: row.updated_at,
      },
    });
  } catch (error) {
    return handleError(res, error, 'getTransactionStatus');
  }
};

// POST /api/transactions/:invoice_code/simulate-pay (Simulasi Pelunasan Demo Non-Production)
const simulatePayTransaction = async (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return fail(res, 403, 'Simulasi pembayaran tidak diizinkan pada lingkungan production.');
  }

  const actorId = getActorId(req);
  if (!actorId) return fail(res, 401, 'Identitas kasir tidak terdeteksi.');

  const invoiceCode = typeof req.params.invoice_code === 'string'
    ? req.params.invoice_code.trim()
    : '';

  if (!invoiceCode) {
    return fail(res, 400, 'Kode invoice wajib diisi.');
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const settled = await settleDigitalTransaction(conn, {
      invoiceCode,
      actorId,
      callbackPayload: {
        simulated: true,
        simulated_by: actorId,
        simulated_at: new Date().toISOString(),
      },
      mutationNotePrefix: 'Penjualan Kasir POS (Simulasi Non-Tunai)',
    });

    if (!settled.alreadySettled) {
      await logAudit(
        {
          userId: actorId,
          action: 'POS_DIGITAL_SETTLEMENT',
          endpoint: `POST /api/transactions/${invoiceCode}/simulate-pay`,
          description: `Simulasi pelunasan transaksi non-tunai ${invoiceCode} sebesar Rp ${formatIdr(settled.grand_total)}`,
        },
        conn
      );
    }

    await conn.commit();

    return res.status(200).json({
      success: true,
      message: settled.alreadySettled
        ? 'Transaksi ini sudah berstatus lunas (settlement).'
        : 'Simulasi pelunasan transaksi berhasil diproses.',
      data: {
        id: settled.id,
        transaction_id: settled.id,
        invoice_code: settled.invoice_code,
        subtotal: settled.subtotal,
        discount: settled.discount,
        grand_total: settled.grand_total,
        payment_method: settled.payment_method,
        payment_status: settled.payment_status,
        payment_reference_id: settled.payment_reference_id,
        paid_at: settled.paid_at,
      },
    });
  } catch (error) {
    await conn.rollback();
    return handleError(res, error, 'simulatePayTransaction');
  } finally {
    conn.release();
  }
};

// GET /api/transactions (Riwayat Transaksi Penjualan)
const getTransactions = async (req, res) => {
  try {
    const { payment_status, payment_method } = req.query;
    const where = [];
    const params = [];

    if (payment_status) {
      if (!PAYMENT_STATUSES.includes(payment_status)) {
        return fail(res, 400, 'Filter payment_status tidak valid.');
      }
      where.push('t.payment_status = ?');
      params.push(payment_status);
    }
    if (payment_method) {
      if (!PAYMENT_METHODS.includes(payment_method)) {
        return fail(res, 400, 'Filter payment_method tidak valid.');
      }
      where.push('t.payment_method = ?');
      params.push(payment_method);
    }

    let limit = 50;
    if (req.query.limit !== undefined && req.query.limit !== '') {
      if (!isPositiveInt(req.query.limit)) {
        return fail(res, 400, 'Parameter limit harus bilangan bulat positif.');
      }
      limit = Math.min(Number(req.query.limit), 500);
    }

    const [rows] = await db.query(
      `SELECT
         t.id,
         t.invoice_code,
         t.subtotal,
         t.discount,
         t.grand_total,
         t.payment_method,
         t.payment_status,
         t.payment_reference_id,
         t.paid_at,
         u.name AS cashier_name,
         t.created_at
       FROM transactions t
       JOIN users u ON t.cashier_id = u.id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY t.id DESC
       LIMIT ?`,
      [...params, limit]
    );

    const formatted = rows.map((row) => ({
      ...row,
      subtotal: Number(row.subtotal),
      discount: Number(row.discount),
      grand_total: Number(row.grand_total),
    }));

    return res.status(200).json({
      success: true,
      message: 'Riwayat transaksi penjualan berhasil diambil.',
      data: formatted,
    });
  } catch (error) {
    return handleError(res, error, 'getTransactions');
  }
};

// GET /api/transactions/:id (Detail Nota & Cetak Struk)
const getTransactionById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isPositiveInt(id)) {
      return fail(res, 404, 'Transaksi tidak ditemukan.');
    }

    const [trxRows] = await db.execute(
      `SELECT
         t.id,
         t.invoice_code,
         t.subtotal,
         t.discount,
         t.grand_total,
         t.payment_method,
         t.payment_status,
         t.payment_reference_id,
         t.paid_at,
         t.cashier_id,
         u.name AS cashier_name,
         t.created_at
       FROM transactions t
       JOIN users u ON t.cashier_id = u.id
       WHERE t.id = ?
       LIMIT 1`,
      [Number(id)]
    );

    if (trxRows.length === 0) {
      return fail(res, 404, 'Transaksi tidak ditemukan.');
    }

    const [itemRows] = await db.execute(
      `SELECT
         ti.id,
         ti.product_id,
         p.code AS product_code,
         p.name AS product_name,
         p.ring_size,
         p.specification,
         ti.quantity,
         ti.cost_price,
         ti.unit_price,
         ti.subtotal
       FROM transaction_items ti
       JOIN products p ON ti.product_id = p.id
       WHERE ti.transaction_id = ?
       ORDER BY ti.id ASC`,
      [Number(id)]
    );

    const header = trxRows[0];
    const items = itemRows.map((it) => ({
      ...it,
      quantity: Number(it.quantity),
      cost_price: Number(it.cost_price),
      unit_price: Number(it.unit_price),
      subtotal: Number(it.subtotal),
    }));

    return res.status(200).json({
      success: true,
      message: 'Detail nota transaksi berhasil diambil.',
      data: {
        ...header,
        subtotal: Number(header.subtotal),
        discount: Number(header.discount),
        grand_total: Number(header.grand_total),
        items,
      },
    });
  } catch (error) {
    return handleError(res, error, 'getTransactionById');
  }
};

module.exports = {
  createCashTransaction,
  createQrisTransaction,
  getTransactions,
  getTransactionStatus,
  simulatePayTransaction,
  getTransactionById,
};
