/* global cy, describe, it, beforeEach, expect */

const getLocalIsoDate = () => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

describe('Frontend E2E — UC-06 & UC-07: Biaya Operasional, Laporan & Dashboard Owner', () => {
  const todayStr = getLocalIsoDate();

  beforeEach(() => {
    cy.loginUI('owner');
  });

  it('[TC-FE-15] Owner mengelola Biaya Operasional, melihat Laporan & Ekspor PDF/Excel, serta Dashboard (positif)', () => {
    const expenseNote = `FE-EXP-${Date.now()}`;

    // 1. CRUD Biaya Operasional (UC-06)
    cy.intercept('GET', '**/api/expenses*').as('loadExpenses');
    cy.visit('/expenses');
    cy.wait('@loadExpenses');

    cy.contains('button', 'Catat Pengeluaran Baru').click();
    cy.intercept('POST', '**/api/expenses').as('createExpense');
    cy.contains('h2', 'Catat Pengeluaran Operasional Baru')
      .closest('form')
      .within(() => {
        cy.contains('label', 'Kategori Biaya')
          .parent()
          .find('select')
          .select('perlengkapan_bengkel');
        cy.contains('label', 'NOMINAL BIAYA (Rp)')
          .parent()
          .find('input')
          .type('150000');
        cy.contains('label', 'Tanggal Pengeluaran')
          .parent()
          .find('input[type="date"]')
          .clear()
          .type(todayStr);
        cy.contains('label', 'Rincian / Keterangan Nota')
          .parent()
          .find('textarea')
          .type(expenseNote);
        cy.contains('button[type="submit"]', 'Simpan Pengeluaran').click();
      });
    cy.wait('@createExpense').its('response.statusCode').should('eq', 201);
    cy.contains('tbody tr', expenseNote).should('be.visible');

    // Hapus data uji agar bersih
    cy.intercept('DELETE', '**/api/expenses/*').as('deleteExpense');
    cy.contains('tbody tr', expenseNote).find('button[aria-label="Hapus"]').click();
    cy.contains('button', 'Ya, Hapus').click();
    cy.wait('@deleteExpense').its('response.statusCode').should('eq', 200);

    // 2. Laporan 3 tab & Ekspor PDF/Excel (UC-07)
    cy.intercept('GET', '**/api/reports/financial*').as('getFinancial');
    cy.visit('/reports');
    cy.wait('@getFinancial').its('response.statusCode').should('eq', 200);
    cy.contains('Ikhtisar Perhitungan Laba Rugi').should('be.visible');

    cy.intercept('GET', '**/api/reports/stock-mutations*').as('getStock');
    cy.contains('button', 'Persediaan & Kartu Mutasi').click();
    cy.wait('@getStock').its('response.statusCode').should('eq', 200);

    cy.intercept('GET', '**/api/reports/audit-trails*').as('getAudit');
    cy.contains('button', 'Log Jejak Audit (Audit Trail)').click();
    cy.wait('@getAudit').its('response.statusCode').should('eq', 200);

    cy.intercept('GET', '**/api/reports/export*format=xlsx*').as('exportXlsx');
    cy.contains('button', 'Ekspor Excel (.xlsx)').click();
    cy.wait('@exportXlsx').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.headers['content-type']).to.include(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
    });

    cy.intercept('GET', '**/api/reports/export*format=pdf*').as('exportPdf');
    cy.contains('button', 'Cetak PDF (.pdf)').click();
    cy.wait('@exportPdf').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.headers['content-type']).to.include('application/pdf');
    });

    // 3. Dashboard Owner
    cy.intercept('GET', '**/api/dashboard/owner-summary').as('getSummary');
    cy.visit('/dashboard');
    cy.wait('@getSummary').its('response.statusCode').should('eq', 200);
    cy.contains('Omzet Penjualan (Bulan Ini)').should('be.visible');
    cy.contains('Estimasi Laba Bersih (Bulan Ini)').should('be.visible');
  });

  it('[TC-FE-16] Validasi form Biaya Operasional kosong/nominal 0 dan rentang tanggal Laporan tidak valid (negatif)', () => {
    // 1. Validasi form Biaya Operasional
    cy.intercept('GET', '**/api/expenses*').as('loadExpenses');
    cy.visit('/expenses');
    cy.wait('@loadExpenses');
    cy.contains('button', 'Catat Pengeluaran Baru').click();
    cy.contains('h2', 'Catat Pengeluaran Operasional Baru')
      .closest('form')
      .within(() => {
        cy.contains('label', 'NOMINAL BIAYA (Rp)').parent().find('input').type('0');
        cy.contains('button[type="submit"]', 'Simpan Pengeluaran').click();
        cy.contains('Kategori biaya operasional wajib dipilih.').should(
          'be.visible'
        );
        cy.contains('Nominal biaya harus lebih dari Rp 0.').should('be.visible');
        cy.contains('button', 'Batal').click();
      });

    // 2. Validasi rentang tanggal terbalik pada Laporan
    cy.intercept('GET', '**/api/reports/financial*').as('getFinancial');
    cy.visit('/reports');
    cy.wait('@getFinancial');
    cy.get('input[aria-label="Tanggal Mulai"]').clear().type('2026-12-31');
    cy.get('input[aria-label="Tanggal Akhir"]').clear().type('2026-01-01');
    cy.contains('button[type="submit"]', 'Terapkan Filter').click();
    cy.contains('Rentang tanggal filter tidak valid.').should('be.visible');
  });
});
