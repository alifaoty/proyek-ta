import { useState } from 'react';
import { AlertTriangle, Eye, EyeOff, KeyRound, Loader2, X } from 'lucide-react';
import { resetUserPassword } from '../../api/userApi';
import { inputCls } from '../../utils/formatters';

export default function ResetPasswordModal({ targetUser, onClose, onSaved }) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!newPassword || newPassword.length < 6) {
      next.newPassword = 'Kata sandi baru minimal 6 karakter.';
    }
    if (confirmPassword !== newPassword) {
      next.confirmPassword = 'Konfirmasi kata sandi tidak cocok.';
    }
    setErrors(next);
    setApiError('');
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      const res = await resetUserPassword(targetUser.id, newPassword);
      onSaved(res.data?.message || `Kata sandi ${targetUser.name} berhasil direset.`);
    } catch (err) {
      setApiError(
        err.response?.data?.message || 'Gagal mereset kata sandi pengguna.'
      );
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose()}
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="w-full max-w-md bg-white border border-slate-200/80 rounded-xl shadow-xl overflow-hidden font-sans text-left"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Reset Kata Sandi Pengguna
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

        <div className="p-5 space-y-4">
          <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
            Atur ulang kata sandi untuk akun{' '}
            <b className="text-slate-900">{targetUser.name}</b> ({targetUser.email}).
          </div>

          {apiError && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{apiError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Kata Sandi Baru <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setErrors((p) => ({ ...p, newPassword: undefined }));
                }}
                placeholder="Minimal 6 karakter"
                className={`${inputCls(errors.newPassword)} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {errors.newPassword && (
              <div className="text-xs text-rose-600 font-medium mt-1">
                {errors.newPassword}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Konfirmasi Kata Sandi Baru <span className="text-rose-600">*</span>
            </label>
            <input
              type={showPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setErrors((p) => ({ ...p, confirmPassword: undefined }));
              }}
              placeholder="Ulangi kata sandi baru"
              className={inputCls(errors.confirmPassword)}
            />
            {errors.confirmPassword && (
              <div className="text-xs text-rose-600 font-medium mt-1">
                {errors.confirmPassword}
              </div>
            )}
          </div>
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
            type="submit"
            disabled={saving}
            className="h-10 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white text-xs font-semibold shadow-xs transition inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{saving ? 'Menyimpan...' : 'Reset Kata Sandi'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
