import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { getProducts } from '../../api/productApi';
import { getMutations } from '../../api/inventoryApi';
import MutationHistoryTable from '../inventory/MutationHistoryTable';

export default function MutationHistoryPage() {
  const [products, setProducts] = useState([]);
  const [mutations, setMutations] = useState([]);
  const [loadingMutations, setLoadingMutations] = useState(true);
  const [typeFilter, setTypeFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [loadError, setLoadError] = useState('');

  const loadProducts = useCallback(() => {
    getProducts()
      .then((res) => setProducts(res.data.data || []))
      .catch(() => setLoadError('Gagal memuat daftar produk.'));
  }, []);

  const loadMutations = useCallback(async () => {
    await Promise.resolve();
    try {
      setLoadError('');
      const params = {};
      if (typeFilter) params.mutation_type = typeFilter;
      if (productFilter) params.product_id = productFilter;
      const res = await getMutations(params);
      setMutations(res.data.data || []);
    } catch {
      setLoadError('Gagal memuat riwayat kartu stok mutasi persediaan.');
    } finally {
      setLoadingMutations(false);
    }
  }, [typeFilter, productFilter]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadMutations();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadMutations]);

  return (
    <div className="min-h-screen bg-slate-50 font-sans p-4 sm:p-6 text-slate-900 space-y-6">
      {/* Header Halaman */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-left">
        <div>
          <h1 className="text-lg font-bold text-slate-900 tracking-tight">
            Riwayat Log Mutasi Stok
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pantau seluruh riwayat mutasi persediaan (barang masuk, penjualan POS,
            barang keluar non-penjualan, dan penyesuaian stok opname).
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            loadProducts();
            setLoadingMutations(true);
            loadMutations();
          }}
          className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Muat Ulang Data</span>
        </button>
      </div>

      {loadError && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium text-left">
          {loadError}
        </div>
      )}

      <MutationHistoryTable
        products={products}
        mutations={mutations}
        loadingMutations={loadingMutations}
        productFilter={productFilter}
        typeFilter={typeFilter}
        onProductFilterChange={(val) => {
          setLoadingMutations(true);
          setProductFilter(val);
        }}
        onTypeFilterChange={(val) => {
          setLoadingMutations(true);
          setTypeFilter(val);
        }}
      />
    </div>
  );
}
