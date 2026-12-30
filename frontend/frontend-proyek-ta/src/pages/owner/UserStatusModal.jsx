import { useState } from 'react';
import { Loader2, UserCheck, UserX, X } from 'lucide-react';
import { updateUserStatus } from '../../api/userApi';

export default function UserStatusModal({ targetUser, onClose, onUpdated, onError }) {
  const [saving, setSaving] = useState(false);
  const willActivate = !targetUser.is_active;

  const handleConfirm = async () => {
    setSaving(true);
    try {
      const res = await updateUserStatus(targetUser.id, willActivate);
      onUpdated(
        res.data?.message ||
          (willActivate
            ? 'Akun berhasil diaktifkan kembali.'
            : 'Akun berhasil dinonaktifkan.')
      );
    } catch (err) {
      onError(
        err.response?.data?.message || 'Gagal mengubah status akun pengguna.'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose()}
    >
      <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-xl shadow-xl overflow-hidden font-sans text-left">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            {willActivate ? (
              <UserCheck className="w-4 h-4 text-emerald-600" />
            ) : (
              <UserX className="w-4 h-4 text-rose-600" />
            )}
            <h2 className="text-sm font-bold text-slate-900">
              {willActivate ? 'Aktifkan Kembali Akun' : 'Nonaktifkan & Cabut Akses'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs text-slate-600 leading-relaxed">
          {willActivate ? (
            <p>
              Akun <b className="text-slate-900">{targetUser.name}</b> (
              {targetUser.email}) akan diaktifkan kembali sehingga dapat masuk
              dan mengakses sistem sesuai perannya ({targetUser.role}).
            </p>
          ) : (
            <>
              <p>
                Apakah Anda yakin ingin menonaktifkan akun{' '}
                <b className="text-slate-900">{targetUser.name}</b> (
                {targetUser.email})?
              </p>
              <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                Akses akun ini akan langsung dicabut: sesi login yang sedang
                berjalan akan otomatis keluar dan akun tidak dapat login lagi
                hingga diaktifkan kembali oleh Owner.
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-10 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={saving}
            className={`h-10 px-4 rounded-lg text-white text-xs font-semibold shadow-xs transition inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer ${
              willActivate
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-rose-600 hover:bg-rose-700'
            }`}
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {saving
                ? 'Memproses...'
                : willActivate
                  ? 'Aktifkan Akun'
                  : 'Nonaktifkan Akun'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
