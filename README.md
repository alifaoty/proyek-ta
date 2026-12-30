# Sistem Informasi Manajemen Persediaan & Kasir POS Toko Ban dan Velg

Aplikasi web terpusat berbasis **Three-Tier Architecture** untuk pengelolaan stok barang *real-time* (ban & velg baru maupun bekas), transaksi kasir **Point of Sale (POS)** tunai & non-tunai terintegrasi **Xendit Payment Gateway (Webhook)**, pengendalian **Stock Opname** berpersetujuan (*approval*), pencatatan biaya operasional, laporan keuangan otomatis beserta ekspor **PDF & Excel**, serta rekam jejak **Audit Trail**.

---

## Teknologi Utama (Tech Stack)

| Lapisan | Teknologi |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, React Router v7, Tailwind CSS v3, Axios, Lucide Icons |
| **Backend** | Node.js, Express.js v5, JSON Web Token (`jsonwebtoken`), `bcryptjs`, `express-rate-limit` |
| **Database** | MySQL / TiDB Cloud Serverless (`mysql2/promise` dengan transaksi ACID & `SELECT ... FOR UPDATE`) |
| **Integrasi & Ekspor** | Xendit Invoices API v2 (QRIS & Virtual Account + Webhook Callback), PDFKit (`.pdf`), ExcelJS (`.xlsx`) |
| **Pengujian Otomatis** | Cypress v16 (12 suite pengujian End-to-End UI & REST API) |

---

## Fitur Utama & Pembagian Hak Akses (RBAC)

Sistem memisahkan hak akses pengguna di sisi UI (`ProtectedRoute`) maupun di sisi server (`authMiddleware` dengan verifikasi JWT & status aktif akun `is_active` di database + `roleMiddleware`):

### 1. Peran `admin` (Kasir & Staf Operasional)
- **Master Produk:** Pengelolaan katalog ban & velg (kode SKU, ukuran ring R13–R20, kondisi baru/bekas, harga beli/HPP, harga jual, dan filter stok).
- **Penerimaan Barang (Inbound):** Pencatatan surat jalan penerimaan barang multi-item dari supplier yang otomatis menambah stok dan memperbarui harga beli secara atomik.
- **Barang Keluar (Outbound Non-Penjualan):** Form khusus pencatatan barang keluar di luar kasir akibat retur/rusak, pemakaian internal, peminjaman, atau kehilangan.
- **Kasir POS (Tunai & Xendit):**
  - **Tunai:** Kalkulasi kembalian, proteksi *anti-price tampering* di sisi server, pemotongan stok atomik, dan cetak struk.
  - **Non-Tunai (Xendit):** Penerbitan tagihan QRIS & Virtual Account (BCA, BNI, BRI, Mandiri), pemantauan status otomatis (*polling* & *webhook*), serta pembatalan tagihan berproteksi *anti-race condition*.
- **Pengajuan Stock Opname:** Input hasil hitung fisik stok rak/gudang dengan isolasi riwayat pengajuan per akun Admin.
- **Ganti Kata Sandi Mandiri:** Pembaruan kata sandi akun sendiri melalui modal di footer sidebar dengan verifikasi kata sandi lama.

### 2. Peran `owner` (Pemilik Toko)
Memiliki seluruh akses operasional ditambah fitur pengendalian & finansial eksklusif:
- **Dashboard Eksekutif Owner:** Ringkasan KPI omzet hari ini, omzet bulanan, laba kotor, biaya operasional, laba bersih, peringatan produk stok habis, dan antrean opname *pending*.
- **Persetujuan Stock Opname (Approve / Reject):** Menyetujui atau menolak pengajuan selisih stok fisik dilengkapi proteksi *anti-stale stock overwrite* (`409 Conflict` bila stok sistem berubah sebelum disetujui).
- **Riwayat Log Mutasi Stok:** Halaman khusus Owner untuk memantau seluruh kartu stok pergerakan barang (masuk, penjualan POS, keluar non-penjualan, dan penyesuaian opname) dilengkapi filter produk dan jenis mutasi.
- **Biaya Operasional:** CRUD pencatatan pengeluaran toko per kategori.
- **Laporan & Audit Trail:** Laporan Laba Rugi, Kartu Mutasi Stok, dan Jejak Audit aktivitas pengguna dengan filter periode serta unduh **PDF** & **Excel (`.xlsx`)**.
- **Manajemen User & Reset Password:** Pengelolaan akun pengguna (tambah akun, edit nama/email/peran, reset kata sandi oleh Owner, serta penonaktifan & pencabutan akses *real-time* yang langsung memutus sesi aktif dan memblokir login ulang).

---

## Struktur Direktori Proyek

```text
proyek-ta/
├── backend/
│   └── backend-proyek-ta/
│       ├── src/
│       │   ├── config/        # Koneksi pool MySQL/TLS, validasi JWT, inisialisasi skema
│       │   ├── controllers/   # Handler logika HTTP per modul bisnis & webhook Xendit
│       │   ├── middlewares/   # Verifikasi JWT, RBAC role guard, & rate limiter
│       │   ├── routes/        # Definisi endpoint REST API (/api/*)
│       │   ├── services/      # Transaksi POS atomik, integrasi Xendit, & generator laporan
│       │   ├── utils/         # Validator input, generator kode dokumen, & audit logger
│       │   └── server.js      # Entry point Express.js
│       ├── .env.example
│       └── package.json
├── frontend/
│   └── frontend-proyek-ta/
│       ├── cypress/
│       │   └── e2e/           # 6 spec E2E Frontend + 6 spec integrasi Backend API
│       ├── src/
│       │   ├── api/           # Axios client (interceptor Bearer JWT) & wrapper endpoint
│       │   ├── components/    # ProtectedRoute, Sidebar, & komponen UI bersama
│       │   ├── contexts/      # AuthContext manajemen sesi login
│       │   ├── hooks/         # Custom hooks (useAuth, usePosCart, useToast)
│       │   └── pages/         # Halaman modul Auth, Master, Inventory, POS, & Owner
│       ├── .env.example
│       ├── vercel.json        # Konfigurasi SPA rewrite untuk deployment Vercel
│       └── package.json
└── docs/                      # Dokumentasi teknis, kontrak API, skema SQL, & skenario uji
```

---

## Panduan Instalasi & Menjalankan di Lokal

### 1. Persiapan Database MySQL
1. Buat database bernama `db_proyek_ta` di MySQL lokal (atau TiDB Cloud).
2. Jalankan skrip struktur tabel dan data awal menggunakan [docs/db-tidb-cloud.sql](docs/db-tidb-cloud.sql) (atau [docs/db-schema.sql](docs/db-schema.sql) diikuti [docs/db-seeder.sql](docs/db-seeder.sql) pada MariaDB/MySQL lokal).

### 2. Konfigurasi & Menjalankan Backend
```bash
cd backend/backend-proyek-ta
npm install
cp .env.example .env
```
Sesuaikan isi `.env` (pastikan `JWT_SECRET` minimal 32 karakter serta isi `XENDIT_SECRET_KEY` dan `XENDIT_WEBHOOK_TOKEN` dari Xendit Sandbox), lalu jalankan server:
```bash
npm run dev
```
Server backend aktif di `http://localhost:5000` (cek konektivitas di `http://localhost:5000/api/health`).

### 3. Konfigurasi & Menjalankan Frontend
```bash
cd frontend/frontend-proyek-ta
npm install
cp .env.example .env
npm run dev
```
Aplikasi web dapat diakses di `http://localhost:5173`.

---

## Pengujian Otomatis (Cypress E2E & API)

Pastikan server **Backend** (`localhost:5000`) dan **Frontend** (`localhost:5173`) sedang berjalan, lalu jalankan dari folder `frontend/frontend-proyek-ta`:

```bash
# Menjalankan seluruh suite pengujian (Frontend E2E + Backend API)
npm run test:all

# Menjalankan pengujian UI Frontend saja
npm run test:fe

# Menjalankan pengujian kontrak & keamanan Backend API saja
npm run test:be

# Membuka antarmuka interaktif Cypress
npm run cy:open
```

---

## Konfigurasi Deployment Cloud

- **Database (TiDB Cloud Serverless / MySQL Cloud):** Jalankan [docs/db-tidb-cloud.sql](docs/db-tidb-cloud.sql) pada SQL Editor, aktifkan koneksi TLS (`DB_SSL=true`, `DB_PORT=4000`).
- **Backend (Render / Railway):** Set *Root Directory* ke `backend/backend-proyek-ta`, *Start Command* `npm start`, dan daftarkan domain frontend pada `ALLOWED_ORIGINS`.
- **Frontend (Vercel):** Set *Root Directory* ke `frontend/frontend-proyek-ta` dan set variabel `VITE_API_URL=https://<domain-backend>/api`.
- **Xendit Sandbox Webhook:** Arahkan URL *Invoices paid/expired* pada Dashboard Xendit ke `https://<domain-backend>/api/payment/xendit-webhook` dengan token verifikasi yang sama dengan `XENDIT_WEBHOOK_TOKEN`.

---