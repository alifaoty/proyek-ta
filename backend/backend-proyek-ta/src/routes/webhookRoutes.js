const express = require('express');
const webhookController = require('../controllers/webhookController');
const { webhookRateLimiter } = require('../middlewares/rateLimitMiddleware');

const router = express.Router();

// Endpoint publik untuk menerima callback Xendit Invoices (diverifikasi dengan header x-callback-token)
router.post('/xendit-webhook', webhookRateLimiter, webhookController.handleXenditWebhook);

module.exports = router;
