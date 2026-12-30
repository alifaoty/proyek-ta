const jwt = require('jsonwebtoken');
const db = require('../config/database');
const { JWT_SECRET } = require('../config/jwtConfig');

// Verifikasi header Authorization: Bearer <token> dan status aktif pengguna di database
const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Akses ditolak. Token tidak disediakan.' });
  }
  const token = authHeader.split(' ')[1];

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ success: false, message: 'Token tidak valid atau kedaluwarsa' });
  }

  try {
    const userId = decoded?.id || decoded?.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Token tidak valid atau kedaluwarsa' });
    }

    const [rows] = await db.execute(
      'SELECT id, name, email, role, is_active FROM users WHERE id = ? LIMIT 1',
      [userId]
    );

    if (rows.length === 0) {
      return res.status(401).json({ success: false, message: 'Sesi tidak valid. Akun tidak ditemukan.' });
    }

    const user = rows[0];
    if (!Number(user.is_active)) {
      return res.status(401).json({
        success: false,
        message: 'Akun Anda telah dinonaktifkan. Hubungi Owner.',
      });
    }

    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      is_active: true,
    };
    return next();
  } catch (error) {
    console.error('Kesalahan authMiddleware:', error);
    return res.status(500).json({ success: false, message: 'Gagal memverifikasi sesi pengguna' });
  }
};

module.exports = authMiddleware;
