const XENDIT_INVOICES_URL = 'https://api.xendit.co/v2/invoices';

const DEFAULT_PAYMENT_METHODS = [
  'QRIS',
  'BCA',
  'BNI',
  'BRI',
  'MANDIRI',
  'OVO',
  'DANA',
  'SHOPEEPAY',
];

const buildLocalFallback = (invoiceCode) => ({
  xenditInvoiceId: `SIM-INV-${invoiceCode}`,
  invoiceUrl: null,
});

/**
 * Menerbitkan tagihan pembayaran digital melalui Xendit Invoices API (v2).
 * Apabila XENDIT_SECRET_KEY kosong atau koneksi/permintaan ke Xendit gagal,
 * mengembalikan fallback simulasi lokal agar alur kasir tetap berjalan aman.
 *
 * @param {Object} params
 * @param {string} params.invoiceCode - Kode invoice transaksi lokal (external_id)
 * @param {number} params.amount - Total nominal tagihan dalam Rupiah
 * @param {string} [params.description] - Deskripsi tagihan
 * @returns {Promise<{ xenditInvoiceId: string, invoiceUrl: string|null }>}
 */
const createXenditInvoice = async ({ invoiceCode, amount, description }) => {
  const secretKey = typeof process.env.XENDIT_SECRET_KEY === 'string'
    ? process.env.XENDIT_SECRET_KEY.trim()
    : '';

  if (!secretKey) {
    return buildLocalFallback(invoiceCode);
  }

  try {
    const basicToken = Buffer.from(`${secretKey}:`).toString('base64');
    const payload = {
      external_id: invoiceCode,
      amount: Math.round(Number(amount)),
      description: description || `Pembayaran Transaksi POS ${invoiceCode}`,
      currency: 'IDR',
      payment_methods: DEFAULT_PAYMENT_METHODS,
    };

    const response = await fetch(XENDIT_INVOICES_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      console.warn(
        `[xenditService] Gagal membuat invoice Xendit (HTTP ${response.status}): ${errText}. Menggunakan fallback lokal.`
      );
      return buildLocalFallback(invoiceCode);
    }

    const data = await response.json();
    if (!data || !data.id) {
      console.warn('[xenditService] Respons Xendit tidak memiliki ID invoice. Menggunakan fallback lokal.');
      return buildLocalFallback(invoiceCode);
    }

    return {
      xenditInvoiceId: String(data.id),
      invoiceUrl: data.invoice_url || null,
    };
  } catch (error) {
    console.warn(
      `[xenditService] Koneksi ke Xendit gagal (${error.message}). Menggunakan fallback lokal.`
    );
    return buildLocalFallback(invoiceCode);
  }
};

module.exports = {
  DEFAULT_PAYMENT_METHODS,
  createXenditInvoice,
};
