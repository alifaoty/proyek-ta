import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Loader2,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { getTransactionStatus } from '../../api/transactionApi';
import { formatDateTime, rupiah } from '../../utils/formatters';

// Modal Tagihan Non-Tunai Xendit (saat pending) & Cetak Struk Nota Lunas (saat settlement)
export default function ReceiptModal({
  receipt,
  onSettled,
  onCancelPending,
  onNewTransaction,
}) {
  const [localStatus, setLocalStatus] = useState(null);
  const [localMethod, setLocalMethod] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const settledHandledRef = useRef(false);

  const currentStatus = localStatus || receipt.payment_status;
  const currentMethod = String(
    localMethod || receipt.payment_method || ''
  ).toLowerCase();

  const isCash = currentMethod === 'cash';
  const isQrisPending =
    String(receipt.payment_method || '').toLowerCase() === 'qris' &&
    currentStatus === 'pending';

  const statusLabel =
    currentStatus === 'settlement'
      ? 'Lunas'
      : currentStatus === 'pending'
        ? 'Menunggu'
        : currentStatus === 'expire'
          ? 'Kedaluwarsa'
          : currentStatus === 'cancel'
            ? 'Dibatalkan'
            : currentStatus;

  const methodLabel =
    currentMethod === 'cash'
      ? 'Tunai'
      : currentMethod === 'va'
        ? 'Virtual Account'
        : currentMethod.toUpperCase();

  const markAsSettled = useCallback(
    (settledData = {}) => {
      setLocalStatus('settlement');
      if (settledData.payment_method) {
        setLocalMethod(settledData.payment_method);
      }
      if (!settledHandledRef.current) {
        settledHandledRef.current = true;
        onSettled?.(settledData);
      }
    },
    [onSettled]
  );

  // Polling status pembayaran tiap 3 detik selama metode qris masih berstatus pending
  useEffect(() => {
    if (!isQrisPending || !receipt.invoice_code) {
      return undefined;
    }

    let active = true;
    const intervalId = setInterval(async () => {
      try {
        const res = await getTransactionStatus(receipt.invoice_code);
        if (!active) return;
        const statusData = res.data?.data;
        const nextStatus = statusData?.payment_status;

        if (nextStatus === 'settlement') {
          markAsSettled(statusData);
        } else if (nextStatus && nextStatus !== 'pending') {
          setLocalStatus(nextStatus);
        }
      } catch {
        // Abaikan gangguan jaringan sementara saat polling berjalan
      }
    }, 3000);

    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [isQrisPending, receipt.invoice_code, markAsSettled]);

  const handleOpenXenditPage = () => {
    if (!receipt.invoice_url) return;
    window.open(receipt.invoice_url, '_blank', 'noopener,noreferrer');
  };

  const handleCancelInvoice = async () => {
    if (cancelling) return;
    setCancelling(true);
    setCancelError('');
    try {
      const resBody = await onCancelPending?.(receipt.invoice_code);
      if (
        resBody?.already_paid === true ||
        resBody?.data?.payment_status === 'settlement'
      ) {
        setCancelling(false);
        markAsSettled(resBody.data || {});
      }
    } catch (err) {
      setCancelError(
        err.response?.data?.message || 'Gagal membatalkan tagihan pembayaran.'
      );
      setCancelling(false);
    }
  };

  // ============================================================================
  // STATE 1: KARTU TAGIHAN PEMBAYARAN XENDIT (SAAT STATUS MASIH PENDING)
  // ============================================================================
  if (isQrisPending) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden font-sans text-left my-auto">
          {/* Header Kartu Tagihan */}
          <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-bold tracking-tight text-white">
                Pembayaran Non-Tunai (Xendit)
              </h2>
              <div className="text-xs text-slate-300 font-mono mt-0.5">
                No. Invoice: {receipt.invoice_code}
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200 text-[11px] font-semibold shrink-0">
              Pending
            </span>
          </div>

          {/* Isi Kartu Tagihan */}
          <div className="p-5 space-y-4">
            {/* Nominal Total Tagihan Besar */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-center space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Total Tagihan
              </div>
              <div className="text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                {rupiah(receipt.grand_total)}
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                {receipt.invoice_code}
              </div>
            </div>

            {/* Info Metode Pembayaran Tersedia */}
            <div className="px-3.5 py-3 rounded-xl bg-blue-50/70 border border-blue-100 flex items-start gap-2.5">
              <CreditCard className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-700 leading-relaxed">
                <div className="font-semibold text-slate-900">
                  Metode Pembayaran Tersedia
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  QRIS &amp; Virtual Account (BCA, BNI, BRI, Mandiri)
                </div>
              </div>
            </div>

            {/* Indikator Polling Otomatis 3 Detik */}
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-center justify-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600 shrink-0" />
              <span>Menunggu konfirmasi pembayaran dari Xendit...</span>
            </div>

            {cancelError && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{cancelError}</span>
              </div>
            )}

            {/* Tombol Aksi Utama & Pembatalan */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleOpenXenditPage}
                disabled={!receipt.invoice_url || cancelling}
                className="w-full h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs transition inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ExternalLink className="w-4 h-4 shrink-0" />
                <span>Buka Halaman Pembayaran Xendit</span>
              </button>

              {!receipt.invoice_url && (
                <p className="text-[11px] text-center text-slate-400">
                  Tautan Xendit tidak tersedia (mode fallback lokal).
                </p>
              )}

              <button
                type="button"
                onClick={handleCancelInvoice}
                disabled={cancelling}
                className="w-full h-10 px-4 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 disabled:opacity-50 disabled:cursor-not-allowed text-rose-600 text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {cancelling && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                )}
                <span>Batalkan Tagihan (×)</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // STATE 2: STRUK NOTA KASIR LUNAS (SAAT SETTLEMENT / TRANSAKSI SELESAI)
  // ============================================================================
  const isSettled = currentStatus === 'settlement';
  const bannerBg = isSettled ? 'bg-emerald-600' : 'bg-rose-600';
  const badgeBg = isSettled
    ? 'bg-emerald-700 text-emerald-100'
    : 'bg-rose-700 text-rose-100';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden font-sans text-left my-auto">
        {/* Banner Status Struk (disembunyikan saat print) */}
        <div
          className={`px-5 py-3.5 ${bannerBg} text-white flex items-center justify-between print:hidden`}
        >
          <div className="flex items-center gap-2">
            {isSettled ? (
              <CheckCircle2 className="w-5 h-5 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0" />
            )}
            <div>
              <div className="text-xs font-bold">
                {isSettled
                  ? isCash
                    ? 'Transaksi Berhasil Diproses'
                    : 'Pembayaran Lunas'
                  : 'Tagihan Tidak Aktif'}
              </div>
              <div className="text-[11px] text-white/85 font-mono">
                {receipt.invoice_code}
              </div>
            </div>
          </div>
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${badgeBg}`}
          >
            {isSettled ? 'Pembayaran Lunas' : statusLabel}
          </span>
        </div>

        {/* Area Struk Nota Cetak */}
        <div
          id="pos-receipt-printable"
          className="p-5 text-xs text-slate-800 space-y-3"
        >
          <div className="text-center border-b border-dashed border-slate-300 pb-3">
            <div className="text-sm font-bold uppercase tracking-tight text-slate-900">
              Toko Ban &amp; Velg
            </div>
            <div className="text-[11px] text-slate-500">
              Sistem Kasir POS &amp; Manajemen Inventori
            </div>
          </div>

          <div className="space-y-1 text-[11px] font-sans tabular-nums border-b border-dashed border-slate-300 pb-2.5">
            <div className="flex justify-between">
              <span className="text-slate-500">No. Faktur:</span>
              <span className="font-mono font-bold text-slate-900">
                {receipt.invoice_code}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Tanggal:</span>
              <span className="text-right">
                {formatDateTime(receipt.created_at)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Kasir:</span>
              <span className="text-right">{receipt.cashier_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Metode Bayar:</span>
              <span className="uppercase font-semibold text-right">
                {methodLabel}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Status Bayar:</span>
              <span
                className={`uppercase font-bold text-right ${
                  isSettled ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {statusLabel}
              </span>
            </div>
          </div>

          {/* Daftar Item Belanja */}
          <div className="space-y-2 border-b border-dashed border-slate-300 pb-3 font-sans tabular-nums">
            {receipt.items.map((it, idx) => (
              <div key={idx} className="text-[11px]">
                <div className="font-semibold text-slate-900">
                  {it.product_name}{' '}
                  <span className="text-slate-500">({it.ring_size})</span>
                </div>
                <div className="flex justify-between items-baseline text-slate-600 mt-0.5">
                  <span>
                    {it.quantity} x {rupiah(it.unit_price)}
                  </span>
                  <span className="font-semibold text-slate-900 text-right tabular-nums">
                    {rupiah(it.subtotal)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Ringkasan Pembayaran */}
          <div className="space-y-1 font-sans tabular-nums text-xs">
            <div className="flex justify-between items-baseline text-slate-600">
              <span>Subtotal</span>
              <span className="text-right tabular-nums">
                {rupiah(receipt.subtotal)}
              </span>
            </div>
            {receipt.discount > 0 && (
              <div className="flex justify-between items-baseline text-rose-600">
                <span>Diskon</span>
                <span className="text-right tabular-nums">
                  - {rupiah(receipt.discount)}
                </span>
              </div>
            )}
            <div className="flex justify-between items-baseline text-sm font-bold text-slate-900 pt-1 border-t border-slate-200">
              <span>TOTAL</span>
              <span className="text-right tabular-nums">
                {rupiah(receipt.grand_total)}
              </span>
            </div>
            {isCash && (
              <>
                <div className="flex justify-between items-baseline text-slate-600 pt-1">
                  <span>Tunai Diterima</span>
                  <span className="text-right tabular-nums">
                    {rupiah(receipt.paid_amount)}
                  </span>
                </div>
                <div className="flex justify-between items-baseline font-bold text-emerald-700">
                  <span>Kembalian</span>
                  <span className="text-right tabular-nums">
                    {rupiah(receipt.change_amount)}
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="text-center text-[11px] text-slate-400 pt-2 border-t border-dashed border-slate-200">
            Terima kasih atas kunjungan Anda
          </div>
        </div>

        {/* Tombol Aksi Modal Nota */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 print:hidden">
          {isSettled ? (
            <>
              <button
                type="button"
                onClick={() => window.print()}
                className="h-10 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak Struk</span>
              </button>
              <button
                type="button"
                onClick={onNewTransaction}
                className="h-10 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer shadow-xs ml-auto"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Transaksi Baru</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onCancelPending?.(null)}
              className="h-10 px-4 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer shadow-xs ml-auto"
            >
              <span>Kembali ke Keranjang</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
