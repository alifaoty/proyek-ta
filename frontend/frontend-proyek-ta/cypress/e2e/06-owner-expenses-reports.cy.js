/* global cy, describe, it, before, after, beforeEach, expect */

const API_BASE_URL = 'http://localhost:5000/api';

const OWNER = {
  email: 'owner@tokobanvelg.com',
  password: 'password123',
};

const getLocalIsoDate = () => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

describe('Modul 6: Biaya Operasional, Laporan & Dashboard Owner', () => {
  const ts = Date.now();
  const todayStr = getLocalIsoDate();
  const expenseNote = `CY-EXP-${ts}`;

  const outOfStockProduct = {
    id: null,
    code: `CY-OUT-${ts}`,
    name: 'Ban Uji Stok Habis Dashboard',
  };

  before(() => {
    // Setup 1 produk uji dengan stok awal 0 unit untuk menguji panel Peringatan Stok Habis di Dashboard Owner
    cy.apiLogin(OWNER.email, OWNER.password).then((ownerToken) => {
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/products`,
        headers: { Authorization: `Bearer ${ownerToken}` },
        body: {
          code: outOfStockProduct.code,
          name: outOfStockProduct.name,
          category: 'ban',
          item_condition: 'baru',
          ring_size: 'R16',
          specification: '205/55 R16',
          purchase_price: 500000,
          selling_price: 650000,
          current_stock: 0,
        },
      }).then((res) => {
        expect(res.status).to.eq(201);
        outOfStockProduct.id = res.body.data.id;
      });
    });
  });

  after(() => {
    // Bersihkan produk uji stok 0 setelah seluruh rangkaian Modul 6 selesai
    if (!outOfStockProduct.id) return;
    cy.apiLogin(OWNER.email, OWNER.password).then((ownerToken) => {
      cy.request({
        method: 'DELETE',
        url: `${API_BASE_URL}/products/${outOfStockProduct.id}`,
        headers: { Authorization: `Bearer ${ownerToken}` },
      })
        .its('status')
        .should('eq', 200);
    });
  });

  beforeEach(() => {
    cy.login(OWNER.email, OWNER.password);
  });

  it('OWN-01: CRUD Biaya Operasional lengkap (Tambah, Update KPI StatsBar, Edit, Filter, dan Hapus bersih)', () => {
    let initialRecords = 0;
    let initialTotalAmount = 0;
    let createdExpenseId = null;
    let createdExpenseCode = null;

    cy.intercept('GET', '**/api/expenses*').as('loadInitialExpenses');
    cy.visit('/expenses');

    cy.wait('@loadInitialExpenses').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      initialRecords = Number(response.body.summary?.total_records || 0);
      initialTotalAmount = Number(response.body.summary?.total_amount || 0);
    });

    cy.contains('h1', 'Biaya Operasional').should('be.visible');
    cy.contains('Total Pengeluaran (Periode Terfilter)').should('be.visible');
    cy.contains('Jumlah Catatan Beban').should('be.visible');
    cy.contains('Kategori Pengeluaran Terbesar').should('be.visible');

    // 1. Tambah Pengeluaran Baru (Rp 150.000)
    cy.contains('button', 'Catat Pengeluaran Baru').click();

    cy.intercept('POST', '**/api/expenses').as('createExpense');
    cy.intercept('GET', '**/api/expenses*').as('reloadAfterCreate');

    cy.contains('h2', 'Catat Pengeluaran Operasional Baru')
      .should('be.visible')
      .closest('form')
      .within(() => {
        cy.contains('label', 'Kategori Biaya')
          .parent()
          .find('select')
          .select('perlengkapan_bengkel');

        cy.contains('label', 'NOMINAL BIAYA (Rp)')
          .parent()
          .find('input')
          .clear()
          .type('150000')
          .should('have.value', '150.000');

        cy.contains('label', 'Tanggal Pengeluaran')
          .parent()
          .find('input[type="date"]')
          .clear()
          .type(todayStr);

        cy.contains('label', 'Rincian / Keterangan Nota')
          .parent()
          .find('textarea')
          .clear()
          .type(expenseNote);

        cy.contains('button[type="submit"]', 'Simpan Pengeluaran').click();
      });

    cy.wait('@createExpense').then(({ response }) => {
      expect(response.statusCode).to.eq(201);
      expect(response.body.success).to.eq(true);
      createdExpenseId = response.body.data.id;
      createdExpenseCode = response.body.data.expense_code;
    });

    cy.wait('@reloadAfterCreate').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.body.summary.total_records).to.eq(initialRecords + 1);
      expect(response.body.summary.total_amount).to.eq(
        initialTotalAmount + 150000
      );
    });

    cy.contains('Data biaya operasional berhasil disimpan.').should(
      'be.visible'
    );

    // Verifikasi tampil di tabel & ExpenseStatsBar ter-update (+1 catatan & +Rp 150.000 dari nilai awal)
    cy.then(() => {
      const expectedTotalFormatted =
        'Rp ' + (initialTotalAmount + 150000).toLocaleString('id-ID');

      cy.contains('Jumlah Catatan Beban')
        .parent()
        .should('contain.text', `${initialRecords + 1} transaksi`);

      cy.contains('Total Pengeluaran (Periode Terfilter)')
        .parent()
        .should('contain.text', expectedTotalFormatted);
    });

    cy.contains('tbody tr', expenseNote)
      .should('be.visible')
      .and('contain.text', 'Perlengkapan Bengkel')
      .and('contain.text', 'Rp 150.000');

    // 2. Edit Nominal Pengeluaran menjadi Rp 225.000
    cy.contains('tbody tr', expenseNote)
      .find('button[aria-label="Edit"]')
      .click();

    cy.intercept('PUT', '**/api/expenses/*').as('updateExpense');
    cy.intercept('GET', '**/api/expenses*').as('reloadAfterUpdate');

    cy.contains('h2', 'Edit Biaya Operasional')
      .should('be.visible')
      .closest('form')
      .within(() => {
        cy.contains('label', 'NOMINAL BIAYA (Rp)')
          .parent()
          .find('input')
          .clear()
          .type('225000')
          .should('have.value', '225.000');

        cy.contains('button[type="submit"]', 'Simpan Perubahan').click();
      });

    cy.wait('@updateExpense').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.body.data.id).to.eq(createdExpenseId);
      expect(response.body.data.amount).to.eq(225000);
    });

    cy.wait('@reloadAfterUpdate');
    cy.contains('Data biaya operasional berhasil diperbarui.').should(
      'be.visible'
    );
    cy.contains('tbody tr', expenseNote).should('contain.text', 'Rp 225.000');

    // 3. Filter berdasarkan Kategori dan Rentang Tanggal
    cy.intercept('GET', '**/api/expenses*').as('filterByCategory');
    cy.get('#expense-category-filter').select('perlengkapan_bengkel');
    cy.wait('@filterByCategory')
      .its('request.url')
      .should('include', 'category=perlengkapan_bengkel');

    cy.intercept('GET', '**/api/expenses*').as('filterByStartDate');
    cy.get('input[aria-label="Tanggal Mulai"]').clear().type(todayStr);
    cy.wait('@filterByStartDate')
      .its('request.url')
      .should('include', `start_date=${todayStr}`);

    cy.intercept('GET', '**/api/expenses*').as('filterByEndDate');
    cy.get('input[aria-label="Tanggal Akhir"]').clear().type(todayStr);
    cy.wait('@filterByEndDate')
      .its('request.url')
      .should('include', `end_date=${todayStr}`);

    cy.contains('tbody tr', expenseNote).should('be.visible');

    // 4. Hapus catatan uji agar data kembali bersih
    cy.contains('tbody tr', expenseNote)
      .find('button[aria-label="Hapus"]')
      .click();

    cy.intercept('DELETE', '**/api/expenses/*').as('deleteExpense');
    cy.intercept('GET', '**/api/expenses*').as('reloadAfterDelete');

    cy.contains('h2', 'Hapus Biaya Operasional?').should('be.visible');
    cy.then(() => {
      cy.contains(createdExpenseCode).should('be.visible');
    });
    cy.contains('button', 'Ya, Hapus').click();

    cy.wait('@deleteExpense').its('response.statusCode').should('eq', 200);
    cy.wait('@reloadAfterDelete');

    cy.contains('Data biaya operasional berhasil dihapus.').should(
      'be.visible'
    );
    cy.contains('tbody tr', expenseNote).should('not.exist');
  });

  it('OWN-02: Menolak input Biaya Operasional tanpa kategori dan nominal 0 di UI maupun via API (400 Bad Request)', () => {
    cy.intercept('GET', '**/api/expenses*').as('loadExpenses');
    cy.visit('/expenses');
    cy.wait('@loadExpenses');

    cy.contains('button', 'Catat Pengeluaran Baru').click();

    // 1. Verifikasi pesan validasi merah di UI saat kategori kosong & nominal 0
    cy.contains('h2', 'Catat Pengeluaran Operasional Baru')
      .should('be.visible')
      .closest('form')
      .within(() => {
        cy.contains('label', 'NOMINAL BIAYA (Rp)')
          .parent()
          .find('input')
          .clear()
          .type('0');

        cy.contains('button[type="submit"]', 'Simpan Pengeluaran').click();

        cy.contains('Kategori biaya operasional wajib dipilih.').should(
          'be.visible'
        );
        cy.contains('Nominal biaya harus lebih dari Rp 0.').should(
          'be.visible'
        );

        cy.contains('button', 'Batal').click();
      });

    // 2. Verifikasi penolakan langsung di Backend API dengan nominal 0
    cy.apiLogin(OWNER.email, OWNER.password).then((ownerToken) => {
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/expenses`,
        headers: { Authorization: `Bearer ${ownerToken}` },
        body: {
          category: 'perlengkapan_bengkel',
          amount: 0,
          expense_date: todayStr,
          notes: 'Uji negatif nominal 0 via API',
        },
        failOnStatusCode: false,
      }).then((res) => {
        expect(res.status).to.eq(400);
        expect(res.body.success).to.eq(false);
        expect(res.body.message).to.include(
          'Nominal biaya harus lebih dari Rp 0'
        );
      });
    });
  });

  it('OWN-03: Memuat ketiga tab Laporan (Laba/Rugi, Persediaan & Kartu Mutasi, Audit Trail) beserta filter periode tanggal', () => {
    cy.intercept('GET', '**/api/reports/financial*').as('getFinancialReport');
    cy.visit('/reports');

    // Tab 1: Laporan Laba / Rugi (aktif secara bawaan)
    cy.wait('@getFinancialReport').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.body.success).to.eq(true);
    });

    cy.contains('h1', 'Laporan & Audit').should('be.visible');
    cy.contains('Total Omzet Penjualan').should('be.visible');
    cy.contains('Total HPP (Modal Terjual)').should('be.visible');
    cy.contains('Ikhtisar Perhitungan Laba Rugi').should('be.visible');

    // Tab 2: Persediaan & Kartu Mutasi
    cy.intercept('GET', '**/api/reports/stock-mutations*').as(
      'getStockMutationsReport'
    );
    cy.contains('button', 'Persediaan & Kartu Mutasi').click();

    cy.wait('@getStockMutationsReport').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.body.success).to.eq(true);
    });

    cy.contains('Total Varian Produk (SKU)').should('be.visible');
    cy.contains('Total Nilai Aset Persediaan').should('be.visible');
    cy.contains('Kartu Mutasi Persediaan Periode Terfilter').should(
      'be.visible'
    );

    // Tab 3: Log Jejak Audit (Audit Trail)
    cy.intercept('GET', '**/api/reports/audit-trails*').as(
      'getAuditTrailsReport'
    );
    cy.contains('button', 'Log Jejak Audit (Audit Trail)').click();

    cy.wait('@getAuditTrailsReport').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.body.success).to.eq(true);
    });

    cy.contains('Log Jejak Audit Aktivitas Sistem (Audit Trail)').should(
      'be.visible'
    );

    // Uji penerapan filter rentang tanggal
    cy.intercept('GET', '**/api/reports/audit-trails*').as(
      'filterAuditByPeriod'
    );
    cy.get('input[aria-label="Tanggal Mulai"]').clear().type('2026-01-01');
    cy.get('input[aria-label="Tanggal Akhir"]').clear().type(todayStr);
    cy.contains('button[type="submit"]', 'Terapkan Filter').click();

    cy.wait('@filterAuditByPeriod').then(({ request, response }) => {
      expect(request.url).to.include('start_date=2026-01-01');
      expect(request.url).to.include(`end_date=${todayStr}`);
      expect(response.statusCode).to.eq(200);
    });
  });

  it('OWN-04: Menolak filter rentang tanggal laporan yang tidak valid (Tanggal Mulai > Tanggal Akhir)', () => {
    cy.intercept('GET', '**/api/reports/financial*').as('initialFinancial');
    cy.visit('/reports');
    cy.wait('@initialFinancial');

    cy.get('input[aria-label="Tanggal Mulai"]').clear().type('2026-12-31');
    cy.get('input[aria-label="Tanggal Akhir"]').clear().type('2026-01-01');
    cy.contains('button[type="submit"]', 'Terapkan Filter').click();

    cy.contains('Rentang tanggal filter tidak valid.').should('be.visible');
  });

  it('OWN-05: Mengekspor Laporan ke berkas Excel (.xlsx) dan Cetak PDF (.pdf) dengan header Content-Type yang sesuai', () => {
    cy.intercept('GET', '**/api/reports/financial*').as('initialFinancial');
    cy.visit('/reports');
    cy.wait('@initialFinancial');

    // 1. Ekspor Excel (.xlsx)
    cy.intercept('GET', '**/api/reports/export*format=xlsx*').as('exportXlsx');
    cy.contains('button', 'Ekspor Excel (.xlsx)')
      .should('not.be.disabled')
      .click();

    cy.wait('@exportXlsx').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.headers['content-type']).to.include(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      expect(response.headers['content-disposition']).to.include('.xlsx');
    });

    cy.contains('berhasil diunduh.').should('be.visible');

    // 2. Cetak PDF (.pdf)
    cy.intercept('GET', '**/api/reports/export*format=pdf*').as('exportPdf');
    cy.contains('button', 'Cetak PDF (.pdf)').should('not.be.disabled').click();

    cy.wait('@exportPdf').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.headers['content-type']).to.include('application/pdf');
      expect(response.headers['content-disposition']).to.include('.pdf');
    });

    cy.contains('berhasil diunduh.').should('be.visible');
  });

  it('OWN-06: Menampilkan 3 kartu KPI utama, produk stok 0 di panel peringatan Dashboard Owner, serta pintasan Restock Barang ke /inventory/inbound', () => {
    cy.intercept('GET', '**/api/dashboard/owner-summary').as(
      'getOwnerSummary'
    );
    cy.visit('/dashboard');

    cy.wait('@getOwnerSummary').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.body.success).to.eq(true);
      expect(response.body.data.kpis).to.include.all.keys(
        'today_revenue',
        'monthly_revenue',
        'monthly_gross_profit',
        'monthly_expenses',
        'monthly_net_profit',
        'pending_opname_count'
      );
      const emptyCodes = response.body.data.out_of_stock_products.map(
        (p) => p.code
      );
      expect(emptyCodes).to.include(outOfStockProduct.code);
    });

    // Verifikasi Header & 3 Kartu KPI Utama
    cy.contains('h1', 'Dashboard').should('be.visible');
    cy.contains('Omzet Penjualan (Bulan Ini)').should('be.visible');
    cy.contains('Estimasi Laba Bersih (Bulan Ini)').should('be.visible');
    cy.contains('Opname Menunggu Persetujuan').should('be.visible');

    // Verifikasi Panel Antrean Opname & Panel Peringatan Stok Habis (0 Unit)
    cy.contains('h2', 'Antrean Persetujuan Stok Opname').should('be.visible');
    cy.contains('h2', 'Peringatan Stok Habis (0 Unit)').should('be.visible');

    // Pastikan produk uji stok 0 tampil di daftar peringatan stok habis beserta pintasan Restock Barang
    cy.contains('span', outOfStockProduct.code)
      .scrollIntoView()
      .should('be.visible')
      .closest('div.flex.items-center.justify-between')
      .within(() => {
        cy.contains(outOfStockProduct.name).should('be.visible');
        cy.contains('Habis (0)').should('be.visible');
        cy.contains('a', 'Restock Barang').click();
      });

    cy.location('pathname').should('eq', '/inventory/inbound');
    cy.contains('h1', 'Penerimaan Barang').should('be.visible');
  });
});
