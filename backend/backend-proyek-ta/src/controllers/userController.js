const bcrypt = require('bcryptjs');
const db = require('../config/database');
const { logAudit } = require('../utils/auditLogger');
const { fail, getActorId, handleControllerError } = require('../utils/httpHelper');
const { isPositiveInt } = require('../utils/validators');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ROLES = ['admin', 'owner'];

const serializeUser = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  role: row.role,
  is_active: Boolean(row.is_active),
  created_at: row.created_at,
  updated_at: row.updated_at,
});

// GET /api/users
const getUsers = async (req, res) => {
  try {
    const { search, role, status } = req.query || {};
    const conditions = [];
    const params = [];

    if (search && typeof search === 'string' && search.trim()) {
      const kw = `%${search.trim()}%`;
      conditions.push('(name LIKE ? OR email LIKE ?)');
      params.push(kw, kw);
    }

    if (role && VALID_ROLES.includes(role)) {
      conditions.push('role = ?');
      params.push(role);
    }

    if (status === 'active') {
      conditions.push('is_active = 1');
    } else if (status === 'inactive') {
      conditions.push('is_active = 0');
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [rows] = await db.execute(
      `SELECT id, name, email, role, is_active, created_at, updated_at
       FROM users
       ${whereClause}
       ORDER BY is_active DESC, role DESC, created_at DESC`,
      params
    );

    const [summaryRows] = await db.execute(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) AS inactive,
        SUM(CASE WHEN role = 'owner' THEN 1 ELSE 0 END) AS owners,
        SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) AS admins
       FROM users`
    );

    const s = summaryRows[0] || {};
    return res.status(200).json({
      success: true,
      message: 'Daftar akun pengguna berhasil dimuat',
      data: rows.map(serializeUser),
      summary: {
        total: Number(s.total || 0),
        active: Number(s.active || 0),
        inactive: Number(s.inactive || 0),
        owners: Number(s.owners || 0),
        admins: Number(s.admins || 0),
      },
    });
  } catch (error) {
    return handleControllerError(res, error, 'getUsers');
  }
};

// POST /api/users
const createUser = async (req, res) => {
  try {
    const actorId = getActorId(req);
    const { name, email, password, role } = req.body || {};

    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      return fail(res, 400, 'Nama lengkap wajib diisi (2–100 karakter)');
    }

    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim()) || email.trim().length > 100) {
      return fail(res, 400, 'Format email tidak valid');
    }

    if (typeof password !== 'string' || password.length < 6 || password.length > 100) {
      return fail(res, 400, 'Kata sandi minimal 6 karakter dan maksimal 100 karakter');
    }

    const normalizedRole = role || 'admin';
    if (!VALID_ROLES.includes(normalizedRole)) {
      return fail(res, 400, "Peran harus bernilai 'admin' atau 'owner'");
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const hashedPassword = await bcrypt.hash(password, 10);

    const [result] = await db.execute(
      'INSERT INTO users (name, email, password, role, is_active) VALUES (?, ?, ?, ?, 1)',
      [cleanName, cleanEmail, hashedPassword, normalizedRole]
    );

    const [createdRows] = await db.execute(
      'SELECT id, name, email, role, is_active, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
      [result.insertId]
    );

    await logAudit({
      userId: actorId,
      action: 'CREATE_USER',
      endpoint: 'POST /api/users',
      description: `Owner menambahkan akun baru: ${cleanName} (${cleanEmail}, role: ${normalizedRole})`,
    });

    return res.status(201).json({
      success: true,
      message: 'Akun pengguna berhasil ditambahkan',
      data: serializeUser(createdRows[0]),
    });
  } catch (error) {
    return handleControllerError(res, error, 'createUser', {
      dupMessage: 'Email sudah digunakan oleh akun lain',
    });
  }
};

// PUT /api/users/:id
const updateUser = async (req, res) => {
  try {
    const actorId = Number(getActorId(req));
    const targetId = Number(req.params.id);

    if (!isPositiveInt(targetId)) {
      return fail(res, 400, 'ID pengguna tidak valid');
    }

    const { name, email, role } = req.body || {};

    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      return fail(res, 400, 'Nama lengkap wajib diisi (2–100 karakter)');
    }

    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim()) || email.trim().length > 100) {
      return fail(res, 400, 'Format email tidak valid');
    }

    if (!VALID_ROLES.includes(role)) {
      return fail(res, 400, "Peran harus bernilai 'admin' atau 'owner'");
    }

    if (actorId === targetId && role !== 'owner') {
      return fail(res, 400, 'Anda tidak dapat mengubah peran akun sendiri menjadi admin');
    }

    const [existingRows] = await db.execute(
      'SELECT id, name, email, role FROM users WHERE id = ? LIMIT 1',
      [targetId]
    );
    if (existingRows.length === 0) {
      return fail(res, 404, 'Akun pengguna tidak ditemukan');
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    await db.execute(
      'UPDATE users SET name = ?, email = ?, role = ? WHERE id = ?',
      [cleanName, cleanEmail, role, targetId]
    );

    const [updatedRows] = await db.execute(
      'SELECT id, name, email, role, is_active, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
      [targetId]
    );

    await logAudit({
      userId: actorId,
      action: 'UPDATE_USER',
      endpoint: `PUT /api/users/${targetId}`,
      description: `Owner memperbarui akun #${targetId}: ${cleanName} (${cleanEmail}, role: ${role})`,
    });

    return res.status(200).json({
      success: true,
      message: 'Data akun pengguna berhasil diperbarui',
      data: serializeUser(updatedRows[0]),
    });
  } catch (error) {
    return handleControllerError(res, error, 'updateUser', {
      dupMessage: 'Email sudah digunakan oleh akun lain',
    });
  }
};

// PATCH /api/users/:id/status
const updateUserStatus = async (req, res) => {
  try {
    const actorId = Number(getActorId(req));
    const targetId = Number(req.params.id);

    if (!isPositiveInt(targetId)) {
      return fail(res, 400, 'ID pengguna tidak valid');
    }

    const { is_active } = req.body || {};
    if (typeof is_active !== 'boolean') {
      return fail(res, 400, 'Field is_active wajib berupa boolean (true/false)');
    }

    if (actorId === targetId && !is_active) {
      return fail(res, 400, 'Anda tidak dapat menonaktifkan akun Anda sendiri');
    }

    const [existingRows] = await db.execute(
      'SELECT id, name, email, role, is_active FROM users WHERE id = ? LIMIT 1',
      [targetId]
    );
    if (existingRows.length === 0) {
      return fail(res, 404, 'Akun pengguna tidak ditemukan');
    }

    const target = existingRows[0];
    await db.execute('UPDATE users SET is_active = ? WHERE id = ?', [is_active ? 1 : 0, targetId]);

    const [updatedRows] = await db.execute(
      'SELECT id, name, email, role, is_active, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
      [targetId]
    );

    await logAudit({
      userId: actorId,
      action: is_active ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
      endpoint: `PATCH /api/users/${targetId}/status`,
      description: `Owner ${is_active ? 'mengaktifkan kembali' : 'menonaktifkan & mencabut akses'} akun ${target.name} (${target.email})`,
    });

    return res.status(200).json({
      success: true,
      message: is_active
        ? `Akun ${target.name} berhasil diaktifkan kembali`
        : `Akun ${target.name} berhasil dinonaktifkan dan aksesnya dicabut`,
      data: serializeUser(updatedRows[0]),
    });
  } catch (error) {
    return handleControllerError(res, error, 'updateUserStatus');
  }
};

// PATCH /api/users/:id/reset-password
const resetUserPassword = async (req, res) => {
  try {
    const actorId = Number(getActorId(req));
    const targetId = Number(req.params.id);

    if (!isPositiveInt(targetId)) {
      return fail(res, 400, 'ID pengguna tidak valid');
    }

    const { new_password } = req.body || {};
    if (typeof new_password !== 'string' || new_password.length < 6 || new_password.length > 100) {
      return fail(res, 400, 'Kata sandi baru minimal 6 karakter dan maksimal 100 karakter');
    }

    const [existingRows] = await db.execute(
      'SELECT id, name, email FROM users WHERE id = ? LIMIT 1',
      [targetId]
    );
    if (existingRows.length === 0) {
      return fail(res, 404, 'Akun pengguna tidak ditemukan');
    }

    const target = existingRows[0];
    const hashedPassword = await bcrypt.hash(new_password, 10);
    await db.execute('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, targetId]);

    await logAudit({
      userId: actorId,
      action: 'RESET_USER_PASSWORD',
      endpoint: `PATCH /api/users/${targetId}/reset-password`,
      description: `Owner melakukan reset kata sandi untuk akun ${target.name} (${target.email})`,
    });

    return res.status(200).json({
      success: true,
      message: `Kata sandi akun ${target.name} berhasil direset`,
    });
  } catch (error) {
    return handleControllerError(res, error, 'resetUserPassword');
  }
};

module.exports = {
  getUsers,
  createUser,
  updateUser,
  updateUserStatus,
  resetUserPassword,
};
