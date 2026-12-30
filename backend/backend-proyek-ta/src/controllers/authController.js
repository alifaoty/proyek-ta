const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/database');
const { JWT_EXPIRES_IN, JWT_SECRET } = require('../config/jwtConfig');
const { logAudit } = require('../utils/auditLogger');
const { fail, getActorId, handleControllerError } = require('../utils/httpHelper');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// POST /api/auth/login
const login = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (
      !email || !password ||
      typeof email !== 'string' || typeof password !== 'string' ||
      !EMAIL_REGEX.test(email.trim()) || email.trim().length > 100 ||
      password.length < 6
    ) {
      return res.status(400).json({ success: false, message: 'Email dan password wajib diisi' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const [rows] = await db.execute(
      'SELECT id, name, email, password, role, is_active FROM users WHERE email = ? LIMIT 1',
      [normalizedEmail]
    );

    const user = rows[0];
    const isValid = user ? await bcrypt.compare(password, user.password) : false;

    if (!isValid) {
      return res.status(401).json({ success: false, message: 'Email atau kata sandi tidak valid' });
    }

    if (!Number(user.is_active)) {
      return res.status(403).json({
        success: false,
        message: 'Akun Anda telah dinonaktifkan. Hubungi Owner untuk mengaktifkan kembali.',
      });
    }

    await logAudit({
      userId: user.id,
      action: 'LOGIN',
      endpoint: 'POST /api/auth/login',
      description: `Pengguna ${user.name} (${user.role}) berhasil masuk sistem`
    });

    const token = jwt.sign(
      { id: user.id, name: user.name, role: user.role },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return res.status(200).json({
      success: true,
      message: 'Autentikasi berhasil',
      data: {
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          is_active: true,
        }
      }
    });
  } catch (error) {
    return handleControllerError(res, error, 'login');
  }
};

// GET /api/auth/me
const getMe = async (req, res) => {
  try {
    const [rows] = await db.execute(
      'SELECT id, name, email, role, is_active FROM users WHERE id = ? LIMIT 1',
      [getActorId(req)]
    );

    if (rows.length === 0) {
      return fail(res, 404, 'Pengguna tidak ditemukan');
    }

    const row = rows[0];
    return res.status(200).json({
      success: true,
      message: 'Data profil sesi terverifikasi',
      data: {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        is_active: Boolean(row.is_active),
      }
    });
  } catch (error) {
    return handleControllerError(res, error, 'getMe');
  }
};

// PATCH /api/auth/change-password
const changePassword = async (req, res) => {
  try {
    const actorId = getActorId(req);
    const { current_password, new_password } = req.body || {};

    if (
      typeof current_password !== 'string' || !current_password ||
      typeof new_password !== 'string' || !new_password
    ) {
      return fail(res, 400, 'Kata sandi lama dan kata sandi baru wajib diisi');
    }

    if (new_password.length < 6 || new_password.length > 100) {
      return fail(res, 400, 'Kata sandi baru minimal 6 karakter dan maksimal 100 karakter');
    }

    if (current_password === new_password) {
      return fail(res, 400, 'Kata sandi baru tidak boleh sama dengan kata sandi lama');
    }

    const [rows] = await db.execute(
      'SELECT id, name, password FROM users WHERE id = ? LIMIT 1',
      [actorId]
    );

    if (rows.length === 0) {
      return fail(res, 404, 'Pengguna tidak ditemukan');
    }

    const user = rows[0];
    const isMatch = await bcrypt.compare(current_password, user.password);
    if (!isMatch) {
      return fail(res, 400, 'Kata sandi lama tidak sesuai');
    }

    const hashedPassword = await bcrypt.hash(new_password, 10);
    await db.execute('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, actorId]);

    await logAudit({
      userId: actorId,
      action: 'CHANGE_PASSWORD',
      endpoint: 'PATCH /api/auth/change-password',
      description: `Pengguna ${user.name} memperbarui kata sandi akunnya secara mandiri`
    });

    return res.status(200).json({
      success: true,
      message: 'Kata sandi berhasil diperbarui',
    });
  } catch (error) {
    return handleControllerError(res, error, 'changePassword');
  }
};

module.exports = { login, getMe, changePassword };
