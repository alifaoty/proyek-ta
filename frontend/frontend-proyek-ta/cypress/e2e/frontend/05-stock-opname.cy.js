/* global cy, describe, it */

describe('Frontend E2E — UC-05: Manajemen Stock Opname & Persetujuan Adjustment', () => {
  const comboboxInputSelector =
    'input[placeholder="Cari nama barang, kode SKU, atau ukuran ring..."]';

  it('[TC-FE-13] Admin mengajukan Stock Opname dan Owner menyetujui penyesuaian stok di /owner/stock-approvals (positif)', () => {
    cy.apiLogin('admin').then((adminToken) => {
      cy.createTestProduct(adminToken, { current_stock: 10 }).then((prod) => {
        // 1. Admin mengajukan opname (fisik 8, selisih -2)
        cy.loginUI('admin');
        cy.intercept('GET', '**/api/products*').as('loadProducts');
        cy.intercept('GET', '**/api/stock-opnames*').as('loadHistory');
        cy.intercept('POST', '**/api/stock-opnames').as('submitOpname');

        cy.visit('/inventory/stock-opname');
        cy.wait(['@loadProducts', '@loadHistory']);

        cy.get(comboboxInputSelector).clear().type(prod.code, { delay: 0 });
        cy.contains('button', prod.code).click();
        cy.contains('label', 'Stok Fisik Aktual di Rak')
          .parent()
          .find('input[type="number"]')
          .clear()
          .type('8');
        cy.contains('-2 unit (Kurang/Hilang)').should('be.visible');
        cy.contains(
          'button[type="submit"]',
          'Kirim Pengajuan Stok Opname ke Owner'
        ).click();

        cy.wait('@submitOpname').then(({ response }) => {
          const opnameId = response.body.data.id;
          const opnameCode = response.body.data.opname_code;

          // 2. Owner menyetujui di /owner/stock-approvals
          cy.loginUI('owner');
          cy.intercept('GET', '**/api/stock-opnames*').as('loadPending');
          cy.intercept('PATCH', `**/api/stock-opnames/${opnameId}/approve`).as(
            'approveReq'
          );

          cy.visit('/owner/stock-approvals');
          cy.wait('@loadPending');
          cy.contains('tbody tr', opnameCode)
            .should('be.visible')
            .within(() => cy.contains('button', 'Setujui').click());

          cy.contains('h2', 'Konfirmasi Setujui Stok Opname')
            .closest('form')
            .within(() => {
              cy.get('textarea').type('Disetujui sesuai pengecekan gudang');
              cy.contains(
                'button[type="submit"]',
                'Setujui & Sesuaikan Stok'
              ).click();
            });

          cy.wait('@approveReq').its('response.statusCode').should('eq', 200);
          cy.contains('tbody tr', opnameCode).should('not.exist');
        });
      });
    });
  });

  it('[TC-FE-14] Validasi form Opname kosong/ganda serta Owner menolak pengajuan dengan alasan valid (negatif)', () => {
    cy.apiLogin('admin').then((adminToken) => {
      cy.createTestProduct(adminToken, { current_stock: 10 }).then((prod) => {
        cy.apiRequest({
          method: 'POST',
          url: '/stock-opnames',
          token: adminToken,
          body: { product_id: prod.id, physical_stock: 7 },
        }).then((opnRes) => {
          const opnameId = opnRes.body.data.id;
          const opnameCode = opnRes.body.data.opname_code;

          // 1. Validasi form kosong & pengajuan ganda pending (409) di UI Admin
          cy.loginUI('admin');
          cy.intercept('GET', '**/api/products*').as('loadProducts');
          cy.intercept('POST', '**/api/stock-opnames').as('submitDup');
          cy.visit('/inventory/stock-opname');
          cy.wait('@loadProducts');

          cy.contains(
            'button[type="submit"]',
            'Kirim Pengajuan Stok Opname ke Owner'
          ).click();
          cy.contains(
            'Silakan pilih produk ban atau velg terlebih dahulu.'
          ).should('be.visible');

          cy.get(comboboxInputSelector).clear().type(prod.code, { delay: 0 });
          cy.contains('button', prod.code).click();
          cy.contains('label', 'Stok Fisik Aktual di Rak')
            .parent()
            .find('input[type="number"]')
            .clear()
            .type('6');
          cy.contains(
            'button[type="submit"]',
            'Kirim Pengajuan Stok Opname ke Owner'
          ).click();
          cy.wait('@submitDup').its('response.statusCode').should('eq', 409);

          // 2. Owner menolak pengajuan (validasi alasan kosong -> isi alasan -> berhasil ditolak)
          cy.loginUI('owner');
          cy.intercept('GET', '**/api/stock-opnames*').as('loadPending');
          cy.intercept('PATCH', `**/api/stock-opnames/${opnameId}/reject`).as(
            'rejectReq'
          );

          cy.visit('/owner/stock-approvals');
          cy.wait('@loadPending');
          cy.contains('tbody tr', opnameCode)
            .should('be.visible')
            .within(() => cy.contains('button', 'Tolak').click());

          cy.contains('h2', 'Konfirmasi Tolak Stok Opname')
            .closest('form')
            .within(() => {
              cy.contains('button[type="submit"]', 'Tolak Pengajuan').click();
              cy.contains(
                'Alasan penolakan wajib diisi sebelum menolak pengajuan.'
              ).should('be.visible');

              cy.get('textarea').type('Stok rak belakang belum ikut dihitung');
              cy.contains('button[type="submit"]', 'Tolak Pengajuan').click();
            });

          cy.wait('@rejectReq').its('response.statusCode').should('eq', 200);
          cy.contains('tbody tr', opnameCode).should('not.exist');
        });
      });
    });
  });
});
