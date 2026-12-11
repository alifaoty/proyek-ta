const XENDIT_INVOICES_V2_URL = 'https://api.xendit.co/v2/invoices';
const XENDIT_INVOICES_V1_URL = 'https://api.xendit.co/invoices';

const DEFAULT_PAYMENT_METHODS = ['QRIS', 'BCA', 'BNI', 'BRI', 'MANDIRI'];

const getSecretKey = () =>
  typeof process.env.XENDIT_SECRET_KEY === 'string'
    ? process.env.XENDIT_SECRET_KEY.trim()
    : '';

const buildBasicAuthHeader = (secretKey) =>
  `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`;

const isLocalFallbackInvoiceId = (xenditInvoiceId) =>
  !xenditInvoiceId || String(xenditInvoiceId).trim().startsWith('SIM-INV-');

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
  const secretKey = getSecretKey();
  if (!secretKey) {
    return buildLocalFallback(invoiceCode);
  }

  try {
    const payload = {
      external_id: invoiceCode,
      amount: Math.round(Number(amount)),
      description: description || `Pembayaran Transaksi POS ${invoiceCode}`,
      currency: 'IDR',
      payment_methods: DEFAULT_PAYMENT_METHODS,
    };

    const response = await fetch(XENDIT_INVOICES_V2_URL, {
      method: 'POST',
      headers: {
        Authorization: buildBasicAuthHeader(secretKey),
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
      console.warn(
        '[xenditService] Respons Xendit tidak memiliki ID invoice. Menggunakan fallback lokal.'
      );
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

/**
 * Mengecek status terbaru invoice langsung ke server Xendit:
 * GET https://api.xendit.co/v2/invoices/${xenditInvoiceId}
 * Jika menggunakan ID fallback lokal (SIM-INV-...) atau secret key kosong, mengembalikan { status: 'PENDING' }.
 *
 * @param {string} xenditInvoiceId
 * @returns {Promise<{ status: string, paymentMethod?: string|null, paymentChannel?: string|null, raw?: Object|null }>}
 */
const getXenditInvoiceStatus = async (xenditInvoiceId) => {
  if (isLocalFallbackInvoiceId(xenditInvoiceId)) {
    return { status: 'PENDING', raw: null };
  }

  const secretKey = getSecretKey();
  if (!secretKey) {
    return { status: 'PENDING', raw: null };
  }

  const cleanId = String(xenditInvoiceId).trim();
  try {
    const response = await fetch(
      `${XENDIT_INVOICES_V2_URL}/${encodeURIComponent(cleanId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: buildBasicAuthHeader(secretKey),
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      console.warn(
        `[xenditService] Gagal mengecek status invoice ${cleanId} (HTTP ${response.status}): ${errText}`
      );
      return { status: 'PENDING', raw: null };
    }

    const data = await response.json();
    const status = String(data?.status || 'PENDING')
      .trim()
      .toUpperCase();

    return {
      status,
      paymentMethod: data?.payment_method || null,
      paymentChannel: data?.payment_channel || data?.bank_code || null,
      raw: data || null,
    };
  } catch (error) {
    console.warn(
      `[xenditService] Koneksi cek status Xendit gagal (${error.message}).`
    );
    return { status: 'PENDING', raw: null };
  }
};

/**
 * Membatalkan / mengkedaluwarsakan tagihan aktif di server Xendit:
 * POST https://api.xendit.co/invoices/${xenditInvoiceId}/expire!
 * Jika ID merupakan fallback lokal (SIM-INV-...), langsung dilewati tanpa error.
 *
 * @param {string} xenditInvoiceId
 * @returns {Promise<{ expired: boolean, skipped?: boolean, data?: Object|null }>}
 */
const expireXenditInvoice = async (xenditInvoiceId) => {
  if (isLocalFallbackInvoiceId(xenditInvoiceId)) {
    return { expired: false, skipped: true, data: null };
  }

  const secretKey = getSecretKey();
  if (!secretKey) {
    return { expired: false, skipped: true, data: null };
  }

  const cleanId = String(xenditInvoiceId).trim();
  const response = await fetch(
    `${XENDIT_INVOICES_V1_URL}/${encodeURIComponent(cleanId)}/expire!`,
    {
      method: 'POST',
      headers: {
        Authorization: buildBasicAuthHeader(secretKey),
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(10000),
    }
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Gagal membatalkan invoice Xendit ${cleanId} (HTTP ${response.status}): ${errText}`
    );
  }

  const data = await response.json().catch(() => null);
  return { expired: true, skipped: false, data };
};

module.exports = {
  DEFAULT_PAYMENT_METHODS,
  isLocalFallbackInvoiceId,
  createXenditInvoice,
  getXenditInvoiceStatus,
  expireXenditInvoice,
};
