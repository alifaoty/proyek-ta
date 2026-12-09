const express = require('express');
const webhookController = require('../controllers/webhookController');

const router = express.Router();

// Endpoint publik untuk menerima callback Xendit Invoices (diverifikasi dengan header x-callback-token)
router.post('/xendit-webhook', webhookController.handleXenditWebhook);

module.exports = router;
