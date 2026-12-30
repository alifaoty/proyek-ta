require('dotenv').config();
const express = require('express');
const cors = require('cors');

// Panggil konfigurasi database agar blok tes koneksi di atas otomatis berjalan
const db = require('./config/database');
const { initializeSchemas } = require('./config/schemaInitializer');

const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const inventoryRoutes = require('./routes/inventoryRoutes');
const transactionRoutes = require('./routes/transactionRoutes');
const stockOpnameRoutes = require('./routes/stockOpnameRoutes');
const expenseRoutes = require('./routes/expenseRoutes');
const reportRoutes = require('./routes/reportRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const userRoutes = require('./routes/userRoutes');

const app = express();
app.set('trust proxy', 1);
app.disable('etag');

const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

// Endpoint untuk cek status DB lewat browser atau Postman
app.get('/api/health', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT 1 + 1 AS test');
    res.json({
      success: true,
      message: 'Server dan Database MySQL terhubung lancar!',
      db_status: 'Connected',
      data: rows
    });
  } catch (error) {
    console.error('Health check DB error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Database tidak dapat diakses',
    });
  }
});

// Registrasi rute modul autentikasi
app.use('/api/auth', authRoutes);

// Registrasi rute modul master produk
app.use('/api/products', productRoutes);

// Registrasi rute modul mutasi persediaan
app.use('/api/inventory', inventoryRoutes);

// Registrasi rute modul kasir POS & transaksi penjualan
app.use('/api/transactions', transactionRoutes);

// Registrasi rute modul stock opname & persetujuan adjustment
app.use('/api/stock-opnames', stockOpnameRoutes);

// Registrasi rute modul pengelolaan biaya operasional toko (Khusus Owner)
app.use('/api/expenses', expenseRoutes);

// Registrasi rute modul laporan finansial, audit trail & ekspor data (Khusus Owner)
app.use('/api/reports', reportRoutes);

// Registrasi rute modul dashboard eksekutif Owner (Khusus Owner)
app.use('/api/dashboard', dashboardRoutes);

// Registrasi rute publik webhook pembayaran Xendit
app.use('/api/payment', webhookRoutes);

// Registrasi rute modul manajemen pengguna (Khusus Owner)
app.use('/api/users', userRoutes);

const PORT = process.env.PORT || 5000;

(async () => {
  try {
    await initializeSchemas();
  } catch (error) {
    console.error('Gagal menginisialisasi skema database:', error.message);
  }

  app.listen(PORT, () => {
    console.log(` Server aktif berjalan di http://localhost:${PORT}`);
  });
})();