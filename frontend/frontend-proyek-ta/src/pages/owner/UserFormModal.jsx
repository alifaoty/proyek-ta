import { useState } from 'react';
import { AlertTriangle, Eye, EyeOff, Loader2, X } from 'lucide-react';
import { createUser, updateUser } from '../../api/userApi';
import { inputCls } from '../../utils/formatters';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function UserFormModal({ targetUser, currentUserId, onClose, onSaved }) {
  const isEdit = !!targetUser;
  const isSelf = isEdit && Number(targetUser.id) === Number(currentUserId);

  const [form, setForm] = useState(() =>
    isEdit
      ? {
          name: targetUser.name || '',
          email: targetUser.email || '',
          role: targetUser.role || 'admin',
          password: '',
          confirmPassword: '',
        }
      : {
          name: '',
          email: '',
          role: 'admin',
          password: '',
          confirmPassword: '',
        }
  );
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);

  const validate = () => {
    const next = {};
    if (!form.name.trim() || form.name.trim().length < 2) {
      next.name = 'Nama lengkap minimal 2 karakter.';
    }
    if (!form.email.trim() || !EMAIL_REGEX.test(form.email.trim())) {
      next.email = 'Format email tidak valid.';
    }
    if (!['admin', 'owner'].includes(form.role)) {
      next.role = 'Pilih peran akun.';
    }
    if (!isEdit) {
      if (!form.password || form.password.length < 6) {
        next.password = 'Kata sandi minimal 6 karakter.';
      }
      if (form.confirmPassword !== form.password) {
        next.confirmPassword = 'Konfirmasi kata sandi tidak cocok.';
      }
    }
    return next;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const v = validate();
    setErrors(v);
    setApiError('');
    if (Object.keys(v).length > 0) return;

    setSaving(true);
    try {
      if (isEdit) {
        const res = await updateUser(targetUser.id, {
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          role: form.role,
        });
        onSaved(res.data?.message || 'Data akun pengguna berhasil diperbarui.');
      } else {
        const res = await createUser({
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          role: form.role,
          password: form.password,
        });
        onSaved(res.data?.message || 'Akun pengguna berhasil ditambahkan.');
      }
    } catch (err) {
      setApiError(
        err.response?.data?.message || 'Gagal menyimpan data akun pengguna.'
      );
      setSaving(false);
    }
  };

  const setField = (key) => (e) => {
    setForm((p) => ({ ...p, [key]: e.target.value }));
    setErrors((p) => ({ ...p, [key]: undefined }));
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
          <h2 className="text-sm font-bold text-slate-900">
            {isEdit ? 'Edit Akun Pengguna' : 'Tambah Akun Pengguna Baru'}
          </h2>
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
          {apiError && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{apiError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Nama Lengkap <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={setField('name')}
              placeholder="Contoh: Budi Santoso"
              className={inputCls(errors.name)}
            />
            {errors.name && (
              <div className="text-xs text-rose-600 font-medium mt-1">
                {errors.name}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Email Login <span className="text-rose-600">*</span>
            </label>
            <input
              type="email"
              value={form.email}
              onChange={setField('email')}
              placeholder="Contoh: kasir2@tokoban.com"
              className={inputCls(errors.email)}
            />
            {errors.email && (
              <div className="text-xs text-rose-600 font-medium mt-1">
                {errors.email}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Peran (Role) <span className="text-rose-600">*</span>
            </label>
            <select
              value={form.role}
              onChange={setField('role')}
              disabled={isSelf}
              className={`${inputCls(errors.role)} disabled:bg-slate-100 disabled:text-slate-500`}
            >
              <option value="admin">Admin / Kasir (Operasional)</option>
              <option value="owner">Owner (Akses Penuh)</option>
            </select>
            {isSelf && (
              <div className="text-[11px] text-slate-500 mt-1">
                Peran akun sendiri tidak dapat diturunkan ke admin.
              </div>
            )}
            {errors.role && (
              <div className="text-xs text-rose-600 font-medium mt-1">
                {errors.role}
              </div>
            )}
          </div>

          {!isEdit && (
            <>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Kata Sandi Awal <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={form.password}
                    onChange={setField('password')}
                    placeholder="Minimal 6 karakter"
                    className={`${inputCls(errors.password)} pr-10`}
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
                {errors.password && (
                  <div className="text-xs text-rose-600 font-medium mt-1">
                    {errors.password}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Konfirmasi Kata Sandi <span className="text-rose-600">*</span>
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={form.confirmPassword}
                  onChange={setField('confirmPassword')}
                  placeholder="Ulangi kata sandi awal"
                  className={inputCls(errors.confirmPassword)}
                />
                {errors.confirmPassword && (
                  <div className="text-xs text-rose-600 font-medium mt-1">
                    {errors.confirmPassword}
                  </div>
                )}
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
            type="submit"
            disabled={saving}
            className="h-10 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs font-semibold shadow-xs transition inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {saving
                ? 'Menyimpan...'
                : isEdit
                  ? 'Simpan Perubahan'
                  : 'Tambah Akun'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
