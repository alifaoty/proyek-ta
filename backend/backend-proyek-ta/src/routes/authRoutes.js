const express = require('express');
const { login, getMe, changePassword } = require('../controllers/authController');
const authMiddleware = require('../middlewares/authMiddleware');
const { loginRateLimiter } = require('../middlewares/rateLimitMiddleware');

const router = express.Router();

router.post('/login', loginRateLimiter, login);
router.get('/me', authMiddleware, getMe);
router.patch('/change-password', authMiddleware, changePassword);

module.exports = router;