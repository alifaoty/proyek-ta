const crypto = require('crypto');
const db = require('../config/database');
const { settleDigitalTransaction } = require('../services/transactionService');
const { logAudit } = require('../utils/auditLogger');
const { formatIdr } = require('../utils/formatters');
const { HttpError, fail, handleControllerError } = require('../utils/httpHelper');

const VA_CHANNELS = ['BCA', 'BNI', 'BRI', 'MANDIRI'];

const isValidCallbackToken = (incomingToken, expectedToken) => {
  if (typeof incomingToken !== 'string' || typeof expectedToken !== 'string') {
    return false;
  }
  const incomingBuf = Buffer.from(incomingToken.trim(), 'utf8');
  const expectedBuf = Buffer.from(expectedToken.trim(), 'utf8');
  if (incomingBuf.length === 0 || incomingBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(incomingBuf, expectedBuf);
};

const resolveDbPaymentMethod = (body = {}) => {
  const method = String(body.payment_method || '').trim().toUpperCase();
  const channel = String(body.payment_channel || body.bank_code || '').trim().toUpperCase();

  if (
    method === 'BANK_TRANSFER' ||
    method === 'VIRTUAL_ACCOUNT' ||
    method === 'VA' ||
    VA_CHANNELS.includes(channel)
  ) {
    return 'va';
  }
  return 'qris';
};

// POST /api/payment/xendit-webhook (Callback Publik Xendit Invoices API)
const handleXenditWebhook = async (req, res) => {
  const expectedToken =
    typeof process.env.XENDIT_WEBHOOK_TOKEN === 'string'
      ? process.env.XENDIT_WEBHOOK_TOKEN.trim()
      : '';

  if (!expectedToken) {
    return fail(res, 500, 'Konfigurasi XENDIT_WEBHOOK_TOKEN belum disetel pada server.');
  }

  const incomingToken = req.headers['x-callback-token'];
  if (!isValidCallbackToken(incomingToken, expectedToken)) {
    return fail(res, 401, 'Token callback webhook Xendit tidak valid.');
  }

  const body = req.body || {};
  const invoiceCode =
    typeof body.external_id === 'string' ? body.external_id.trim() : '';
  const rawStatus =
    typeof body.status === 'string' ? body.status.trim().toUpperCase() : '';
  const xenditInvoiceId =
    typeof body.id === 'string' && body.id.trim() ? body.id.trim() : null;

  if (!invoiceCode || !rawStatus) {
    return fail(
      res,
      400,
      'Payload webhook tidak valid: external_id dan status wajib disertakan.'
    );
  }

  // 1. Status Lunas (PAID / SETTLED) -> potong stok, catat mutasi, ubah ke 'settlement'
  if (rawStatus === 'PAID' || rawStatus === 'SETTLED') {
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();

      const settled = await settleDigitalTransaction(conn, {
        invoiceCode,
        paymentReferenceId: xenditInvoiceId,
        paymentMethod: resolveDbPaymentMethod(body),
        callbackPayload: body,
        paidAmount: body.paid_amount ?? body.amount,
        currency: body.currency,
        requireAmountValidation: true,
        mutationNotePrefix: 'Penjualan Kasir POS (Xendit)',
      });

      if (!settled.alreadySettled) {
        await logAudit(
          {
            userId: settled.cashier_id,
            action: 'XENDIT_WEBHOOK_SETTLEMENT',
            endpoint: 'POST /api/payment/xendit-webhook',
            description: `Pelunasan otomatis Xendit ${invoiceCode} (${settled.payment_method.toUpperCase()}) sebesar Rp ${formatIdr(settled.grand_total)}`,
          },
          conn
        );
      }

      await conn.commit();

      return res.status(200).json({
        success: true,
        message: settled.alreadySettled
          ? 'Webhook diterima: transaksi sudah berstatus settlement.'
          : 'Webhook pelunasan Xendit berhasil diproses.',
        data: {
          invoice_code: settled.invoice_code,
          payment_method: settled.payment_method,
          payment_status: settled.payment_status,
          payment_reference_id: settled.payment_reference_id,
          paid_at: settled.paid_at,
        },
      });
    } catch (error) {
      await conn.rollback();
      return handleControllerError(res, error, 'handleXenditWebhook:settle');
    } finally {
      conn.release();
    }
  }

  // 2. Status Kedaluwarsa atau Dibatalkan (EXPIRED / CANCELLED / FAILED)
  if (
    rawStatus === 'EXPIRED' ||
    rawStatus === 'EXPIRE' ||
    rawStatus === 'CANCELLED' ||
    rawStatus === 'CANCELED' ||
    rawStatus === 'CANCEL' ||
    rawStatus === 'FAILED'
  ) {
    const targetStatus =
      rawStatus === 'EXPIRED' || rawStatus === 'EXPIRE' ? 'expire' : 'cancel';

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();

      const [rows] = await conn.execute(
        'SELECT id, invoice_code, payment_status, cashier_id FROM transactions WHERE invoice_code = ? LIMIT 1 FOR UPDATE',
        [invoiceCode]
      );

      if (rows.length === 0) {
        throw new HttpError(
          404,
          `Transaksi dengan kode invoice ${invoiceCode} tidak ditemukan.`
        );
      }

      const trx = rows[0];

      // Hanya ubah bila masih pending (jangan timpa transaksi yang sudah settlement)
      if (trx.payment_status === 'pending') {
        await conn.execute(
          `UPDATE transactions
           SET payment_status = ?,
               payment_reference_id = COALESCE(?, payment_reference_id),
               payment_callback_payload = ?
           WHERE id = ?`,
          [targetStatus, xenditInvoiceId, JSON.stringify(body), trx.id]
        );

        await logAudit(
          {
            userId: trx.cashier_id,
            action:
              targetStatus === 'expire'
                ? 'XENDIT_WEBHOOK_EXPIRED'
                : 'XENDIT_WEBHOOK_CANCELLED',
            endpoint: 'POST /api/payment/xendit-webhook',
            description: `Tagihan non-tunai ${invoiceCode} berubah menjadi ${targetStatus} via webhook Xendit`,
          },
          conn
        );
      }

      await conn.commit();

      return res.status(200).json({
        success: true,
        message:
          trx.payment_status === 'pending'
            ? `Status transaksi diperbarui menjadi '${targetStatus}'.`
            : `Transaksi sudah berstatus '${trx.payment_status}', tidak diubah.`,
        data: {
          invoice_code: trx.invoice_code,
          payment_status:
            trx.payment_status === 'pending' ? targetStatus : trx.payment_status,
        },
      });
    } catch (error) {
      await conn.rollback();
      return handleControllerError(res, error, 'handleXenditWebhook:expireOrCancel');
    } finally {
      conn.release();
    }
  }

  // 3. Status informasi lainnya (mis. PENDING)
  return res.status(200).json({
    success: true,
    message: `Event webhook dengan status '${rawStatus}' diterima tanpa perubahan.`,
  });
};

module.exports = {
  handleXenditWebhook,
};
