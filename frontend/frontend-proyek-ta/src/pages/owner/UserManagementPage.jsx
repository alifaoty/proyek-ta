import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  AlertTriangle,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  UserCheck,
  UserCog,
  UserX,
  Users,
} from 'lucide-react';
import { getUsers } from '../../api/userApi';
import ToastNotification from '../../components/common/ToastNotification';
import useAuth from '../../hooks/useAuth';
import useToast from '../../hooks/useToast';
import { formatDateTime } from '../../utils/formatters';
import ResetPasswordModal from './ResetPasswordModal';
import UserFormModal from './UserFormModal';
import UserStatusModal from './UserStatusModal';

export default function UserManagementPage() {
  const { user } = useAuth();

  const [users, setUsers] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    active: 0,
    inactive: 0,
    owners: 0,
    admins: 0,
  });
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState('');

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [formModal, setFormModal] = useState(null); // null | { targetUser? }
  const [resetTarget, setResetTarget] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const { toast, showToast } = useToast();

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setApiError('');
    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (roleFilter) params.role = roleFilter;
      if (statusFilter) params.status = statusFilter;

      const res = await getUsers(params);
      setUsers(res.data?.data || []);
      setSummary(
        res.data?.summary || {
          total: 0,
          active: 0,
          inactive: 0,
          owners: 0,
          admins: 0,
        }
      );
    } catch (err) {
      setApiError(
        err.response?.data?.message || 'Gagal memuat daftar akun pengguna.'
      );
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter]);

  useEffect(() => {
    if (user?.role === 'owner') {
      const t = setTimeout(() => loadUsers(), 150);
      return () => clearTimeout(t);
    }
  }, [user, loadUsers]);

  if (user && user.role !== 'owner') {
    return <Navigate to="/unauthorized" replace />;
  }

  const hasActiveFilter = Boolean(search.trim() || roleFilter || statusFilter);

  return (
    <div className="min-h-screen bg-slate-50 font-sans p-4 sm:p-6 text-slate-900 space-y-5">
      {/* Header Halaman */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-left">
        <div>
          <h1 className="text-lg font-bold text-slate-900 tracking-tight">
            Manajemen User
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola akun kasir dan owner: tambah akun baru, perbarui data, reset
            kata sandi, atau cabut akses pengguna.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadUsers}
            className="h-10 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            onClick={() => setFormModal({})}
            className="h-10 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs font-semibold shadow-xs transition inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Akun Baru</span>
          </button>
        </div>
      </div>

      {/* KPI Stat Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-left">
        <div className="bg-white border border-slate-200/80 rounded-xl shadow-sm p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Akun
            </div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {summary.total}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {summary.owners} Owner • {summary.admins} Admin
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-xl shadow-sm p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Akun Aktif
            </div>
            <div className="text-2xl font-bold text-emerald-600 tabular-nums mt-1">
              {summary.active}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Memiliki akses login sistem
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-xl shadow-sm p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Akun Nonaktif
            </div>
            <div className="text-2xl font-bold text-rose-600 tabular-nums mt-1">
              {summary.inactive}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Akses dicabut / diblokir
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
            <UserX className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Baris Filter */}
      <div className="bg-white border border-slate-200/80 rounded-xl shadow-sm p-3.5 text-left">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau email pengguna..."
              className="w-full h-9 pl-8 pr-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none transition"
            />
          </div>

          <select
            aria-label="Filter Peran"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-700 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none transition"
          >
            <option value="">Semua Peran</option>
            <option value="owner">Owner</option>
            <option value="admin">Admin / Kasir</option>
          </select>

          <select
            aria-label="Filter Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-700 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none transition"
          >
            <option value="">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setRoleFilter('');
                setStatusFilter('');
              }}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {apiError && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2 text-left">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{apiError}</span>
        </div>
      )}

      {/* Tabel Daftar Akun */}
      <div className="bg-white border border-slate-200/80 rounded-xl shadow-sm overflow-hidden text-left">
        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4">Pengguna</th>
                <th className="py-2.5 px-4 text-center">Peran</th>
                <th className="py-2.5 px-4 text-center">Status Akses</th>
                <th className="py-2.5 px-4">Terdaftar</th>
                <th className="py-2.5 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1.5 text-blue-600" />
                    <span>Memuat daftar akun pengguna...</span>
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500">
                    <UserCog className="w-9 h-9 text-slate-400 mx-auto mb-2" />
                    <div className="font-semibold text-slate-700">
                      Tidak Ada Akun yang Sesuai
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Coba ubah filter pencarian atau tambahkan akun baru.
                    </div>
                  </td>
                </tr>
              ) : (
                users.map((row) => {
                  const isSelf = Number(row.id) === Number(user?.id);
                  return (
                    <tr
                      key={row.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        !row.is_active ? 'bg-slate-50/50 text-slate-500' : ''
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                              row.is_active
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : 'bg-slate-200 text-slate-500'
                            }`}
                          >
                            {(row.name || '?').trim().charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                              <span className="truncate">{row.name}</span>
                              {isSelf && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                                  Anda
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {row.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-4 text-center whitespace-nowrap">
                        {row.role === 'owner' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            <Shield className="w-3 h-3" />
                            Owner
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                            Admin / Kasir
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-4 text-center whitespace-nowrap">
                        {row.is_active ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Aktif
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                            Nonaktif
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-4 whitespace-nowrap font-sans tabular-nums text-[11px] text-slate-500">
                        {formatDateTime(row.created_at)}
                      </td>

                      <td className="py-2.5 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => setFormModal({ targetUser: row })}
                            title="Edit Akun"
                            aria-label="Edit Akun"
                            className="p-1.5 text-slate-400 hover:text-blue-600 rounded-md hover:bg-slate-100 transition cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setResetTarget(row)}
                            title="Reset Kata Sandi"
                            aria-label="Reset Kata Sandi"
                            className="p-1.5 text-slate-400 hover:text-amber-600 rounded-md hover:bg-amber-50 transition cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>

                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => setStatusTarget(row)}
                              title={
                                row.is_active
                                  ? 'Nonaktifkan & Cabut Akses'
                                  : 'Aktifkan Kembali Akun'
                              }
                              aria-label={
                                row.is_active
                                  ? 'Nonaktifkan Akun'
                                  : 'Aktifkan Akun'
                              }
                              className={`p-1.5 rounded-md transition cursor-pointer ${
                                row.is_active
                                  ? 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                                  : 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50'
                              }`}
                            >
                              {row.is_active ? (
                                <UserX className="w-3.5 h-3.5" />
                              ) : (
                                <UserCheck className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {!loading && users.length > 0 && (
          <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-200/80 text-[11px] text-slate-500 font-medium">
            Menampilkan{' '}
            <b className="font-sans tabular-nums text-slate-700">
              {users.length}
            </b>{' '}
            akun pengguna
          </div>
        )}
      </div>

      {/* Modal Tambah / Edit */}
      {formModal && (
        <UserFormModal
          targetUser={formModal.targetUser}
          currentUserId={user?.id}
          onClose={() => setFormModal(null)}
          onSaved={(msg) => {
            setFormModal(null);
            showToast(msg, 'success');
            loadUsers();
          }}
        />
      )}

      {/* Modal Reset Kata Sandi */}
      {resetTarget && (
        <ResetPasswordModal
          targetUser={resetTarget}
          onClose={() => setResetTarget(null)}
          onSaved={(msg) => {
            setResetTarget(null);
            showToast(msg, 'success');
          }}
        />
      )}

      {/* Modal Nonaktifkan / Aktifkan */}
      {statusTarget && (
        <UserStatusModal
          targetUser={statusTarget}
          onClose={() => setStatusTarget(null)}
          onUpdated={(msg) => {
            setStatusTarget(null);
            showToast(msg, 'success');
            loadUsers();
          }}
          onError={(msg) => {
            setStatusTarget(null);
            showToast(msg, 'error');
          }}
        />
      )}

      <ToastNotification toast={toast} />
    </div>
  );
}
