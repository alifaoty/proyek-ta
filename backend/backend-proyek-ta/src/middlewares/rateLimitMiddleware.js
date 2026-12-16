const { rateLimit } = require('express-rate-limit');

const parsePositiveInt = (val, fallback) => {
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : fallback;
};

// Batasi percobaan login gagal (brute-force protection) tanpa mengganggu login valid
const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 menit
  max: parsePositiveInt(process.env.LOGIN_RATE_LIMIT_MAX, 15),
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Terlalu banyak percobaan login gagal. Silakan coba lagi dalam 15 menit.',
  },
});

// Batasi banjir request ke endpoint publik webhook Xendit
const webhookRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 menit
  max: parsePositiveInt(process.env.WEBHOOK_RATE_LIMIT_MAX, 60),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Terlalu banyak permintaan ke endpoint webhook. Silakan coba beberapa saat lagi.',
  },
});

module.exports = {
  loginRateLimiter,
  webhookRateLimiter,
};
