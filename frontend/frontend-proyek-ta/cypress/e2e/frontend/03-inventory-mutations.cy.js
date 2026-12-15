/* global cy, describe, it, beforeEach */

describe('Frontend E2E — UC-03: Transaksi Mutasi Barang (Masuk & Keluar)', () => {
  const searchSelector =
    'input[placeholder="Cari nama barang, kode SKU, atau ukuran ring..."]';

  beforeEach(() => {
    cy.loginUI('admin');
  });

  it('[TC-FE-07] Pencatatan Penerimaan Barang (Inbound) dan Mutasi Keluar (Outbound) memperbarui stok (positif)', () => {
    cy.apiLogin('admin').then((token) => {
      cy.createTestProduct(token, { current_stock: 10 }).then((prod) => {
        // 1. Inbound (+5 -> 15)
        cy.intercept('GET', '**/api/products*').as('loadInbound');
        cy.intercept('POST', '**/api/inventory/inbound').as('createInbound');
        cy.visit('/inventory/inbound');
        cy.wait('@loadInbound');

        cy.get('input[placeholder="PT Gajah Tunggal Perkasa"]')
          .clear()
          .type('PT Mitra Ban Nusantara');
        cy.get('tbody tr')
          .eq(0)
          .within(() => {
            cy.get('select').select(String(prod.id));
            cy.get('input[type="number"]').clear().type('5');
          });
        cy.contains('button[type="submit"]', 'Bukukan Penerimaan Barang').click();
        cy.wait('@createInbound').its('response.statusCode').should('eq', 201);
        cy.contains('Penerimaan barang masuk berhasil dibukukan.').should(
          'be.visible'
        );

        // 2. Outbound (-2 -> 13)
        cy.intercept('GET', '**/api/products*').as('loadOutbound');
        cy.intercept('POST', '**/api/inventory/outbound').as('createOutbound');
        cy.visit('/inventory/outbound');
        cy.wait('@loadOutbound');

        cy.get('form').within(() => {
          cy.contains('label', 'Produk').parent().find('select').select(String(prod.id));
          cy.contains('Sisa Stok Fisik:').should('contain.text', '15');
          cy.contains('label', 'Kuantitas Keluar')
            .parent()
            .find('input[type="number"]')
            .clear()
            .type('2');
          cy.contains('[role="radio"]', 'Retur Rusak / Cacat Pabrik').click();
          cy.contains('button[type="submit"]', 'Simpan Mutasi Keluar').click();
        });
        cy.wait('@createOutbound').its('response.statusCode').should('eq', 201);
        cy.contains('sisa stok: 13').should('be.visible');

        // 3. Verifikasi stok akhir di /master-products = 13 unit
        cy.intercept('GET', '**/api/products*').as('loadMaster');
        cy.visit('/master-products');
        cy.wait('@loadMaster');
        cy.intercept('GET', `**/api/products*search=${prod.code}*`).as('searchProd');
        cy.get(searchSelector).clear().type(prod.code, { delay: 0 });
        cy.wait('@searchProd');
        cy.contains('tbody tr', prod.code).should('contain.text', '13 unit');
      });
    });
  });

  it('[TC-FE-08] Validasi form Inbound kosong dan Outbound melebihi sisa stok fisik (negatif)', () => {
    cy.apiLogin('admin').then((token) => {
      cy.createTestProduct(token, { current_stock: 5 }).then((prod) => {
        // 1. Form Inbound kosong
        cy.intercept('GET', '**/api/products*').as('loadInbound');
        cy.visit('/inventory/inbound');
        cy.wait('@loadInbound');
        cy.contains('button[type="submit"]', 'Bukukan Penerimaan Barang').click();
        cy.contains('Nama supplier wajib diisi.').should('be.visible');
        cy.contains('Produk wajib dipilih.').should('be.visible');

        // 2. Form Outbound melebihi stok (99 > 5) -> pesan error & tombol disabled
        cy.intercept('GET', '**/api/products*').as('loadOutbound');
        cy.visit('/inventory/outbound');
        cy.wait('@loadOutbound');
        cy.get('form').within(() => {
          cy.contains('label', 'Produk').parent().find('select').select(String(prod.id));
          cy.contains('label', 'Kuantitas Keluar')
            .parent()
            .find('input[type="number"]')
            .clear()
            .type('99');
          cy.contains(
            'Kuantitas keluar melebihi sisa stok fisik (5 unit).'
          ).should('be.visible');
          cy.contains('button[type="submit"]', 'Simpan Mutasi Keluar').should(
            'be.disabled'
          );
        });

        cy.deleteTestProduct(token, prod.id);
      });
    });
  });

  it('[TC-FE-09] Tabel Riwayat Log Mutasi Persediaan disembunyikan bagi Admin dan tampil bagi Owner (positif & negatif)', () => {
    // Admin tidak melihat tabel riwayat
    cy.intercept('GET', '**/api/products*').as('loadAdminOutbound');
    cy.visit('/inventory/outbound');
    cy.wait('@loadAdminOutbound');
    cy.contains('h2', 'Riwayat Log Mutasi Persediaan').should('not.exist');

    // Owner melihat tabel riwayat kartu stok
    cy.loginUI('owner');
    cy.intercept('GET', '**/api/inventory/mutations*').as('getMutations');
    cy.visit('/inventory/outbound');
    cy.wait('@getMutations').its('response.statusCode').should('eq', 200);
    cy.contains('h2', 'Riwayat Log Mutasi Persediaan').should('be.visible');
  });
});
