/* global cy, describe, it, beforeEach, expect */

describe('Frontend E2E — UC-02: Pengelolaan Data Master Barang', () => {
  const searchInputSelector =
    'input[placeholder="Cari nama barang, kode SKU, atau ukuran ring..."]';

  beforeEach(() => {
    cy.loginUI('admin');
  });

  it('[TC-FE-04] Tambah, cari/filter, edit (stok terkunci), dan hapus produk di /master-products (positif)', () => {
    const uniqueCode = `FE-PRD-${Date.now()}`;

    cy.intercept('GET', '**/api/products*').as('getProducts');
    cy.intercept('POST', '**/api/products').as('createProduct');

    cy.visit('/master-products');
    cy.wait('@getProducts');

    // 1. Tambah produk baru
    cy.contains('button', 'Tambah Produk').click();
    cy.contains('h2', 'Tambah Produk Baru')
      .closest('form')
      .within(() => {
        cy.contains('label', 'Kode Produk').parent().find('input').type(uniqueCode);
        cy.contains('label', 'Nama Produk').parent().find('input').type('Ban Uji FE');
        cy.contains('label', 'Kategori Produk').parent().find('select').select('ban');
        cy.contains('label', 'Kondisi Produk').parent().find('select').select('baru');
        cy.contains('label', 'Ukuran Ring').parent().find('select').select('R16');
        cy.contains('label', 'Harga Perolehan (Rp)').parent().find('input').type('500000');
        cy.contains('label', 'Harga Jual (Rp)').parent().find('input').type('650000');
        cy.contains('label', 'Stok Awal').parent().find('input').type('10');
        cy.contains('button[type="submit"]', 'Simpan Produk').click();
      });

    cy.wait('@createProduct').its('response.statusCode').should('eq', 201);
    cy.contains('Produk berhasil ditambahkan.').should('be.visible');

    // 2. Cari produk & filter
    cy.intercept('GET', `**/api/products*search=${uniqueCode}*`).as('searchProd');
    cy.get(searchInputSelector).clear().type(uniqueCode, { delay: 0 });
    cy.wait('@searchProd');
    cy.contains('tbody tr', uniqueCode).should('be.visible');

    // 3. Edit produk (pastikan input stok terkunci)
    cy.intercept('PUT', '**/api/products/*').as('updateProduct');
    cy.contains('tbody tr', uniqueCode).find('button[aria-label="Edit"]').click();
    cy.contains('h2', 'Edit Produk')
      .closest('form')
      .within(() => {
        cy.contains('label', 'Stok Fisik (Terkunci)')
          .parent()
          .find('input')
          .should(($input) => {
            expect($input.prop('disabled')).to.eq(true);
            expect($input.prop('readOnly')).to.eq(true);
          });
        cy.contains('label', 'Nama Produk')
          .parent()
          .find('input')
          .clear()
          .type('Ban Uji FE Updated');
        cy.contains('button[type="submit"]', 'Simpan Produk').click();
      });

    cy.wait('@updateProduct').its('response.statusCode').should('eq', 200);
    cy.contains('tbody tr', uniqueCode).should('contain.text', 'Ban Uji FE Updated');

    // 4. Hapus produk uji
    cy.intercept('DELETE', '**/api/products/*').as('deleteProduct');
    cy.contains('tbody tr', uniqueCode).find('button[aria-label="Hapus"]').click();
    cy.contains('button', 'Ya, Hapus').click();
    cy.wait('@deleteProduct').its('response.statusCode').should('eq', 200);
    cy.contains('tbody tr', uniqueCode).should('not.exist');
  });

  it('[TC-FE-05] Validasi form Master Produk menolak input kosong dan Harga Jual < Harga Beli (negatif)', () => {
    cy.intercept('GET', '**/api/products*').as('getProducts');
    cy.visit('/master-products');
    cy.wait('@getProducts');

    cy.contains('button', 'Tambah Produk').click();
    cy.contains('h2', 'Tambah Produk Baru')
      .closest('form')
      .within(() => {
        // Submit kosong
        cy.contains('button[type="submit"]', 'Simpan Produk').click();
        cy.contains('Kode produk wajib diisi.').should('be.visible');
        cy.contains('Nama produk wajib diisi.').should('be.visible');

        // Harga jual < harga beli
        cy.contains('label', 'Kode Produk').parent().find('input').type(`FE-LOW-${Date.now()}`);
        cy.contains('label', 'Nama Produk').parent().find('input').type('Produk Harga Invalid');
        cy.contains('label', 'Harga Perolehan (Rp)').parent().find('input').type('800000');
        cy.contains('label', 'Harga Jual (Rp)').parent().find('input').type('700000');
        cy.contains('label', 'Stok Awal').parent().find('input').type('5');
        cy.contains('button[type="submit"]', 'Simpan Produk').click();
        cy.contains(
          'Harga jual tidak boleh lebih rendah dari harga beli.'
        ).should('be.visible');
      });
  });

  it('[TC-FE-06] Penolakan duplikasi Kode SKU (409) dan penghapusan produk bermutasi (400) di UI (negatif)', () => {
    cy.apiLogin('admin').then((token) => {
      cy.createTestProduct(token, { current_stock: 5 }).then((prod) => {
        cy.apiRequest({
          method: 'POST',
          url: '/inventory/outbound',
          token,
          body: {
            product_id: prod.id,
            quantity: 1,
            reason: 'pemakaian_internal',
          },
        });

        cy.intercept('GET', '**/api/products*').as('getProducts');
        cy.visit('/master-products');
        cy.wait('@getProducts');

        // 1. Duplikasi SKU -> pesan error tampil di modal
        cy.intercept('POST', '**/api/products').as('createDup');
        cy.contains('button', 'Tambah Produk').click();
        cy.contains('h2', 'Tambah Produk Baru')
          .closest('form')
          .within(() => {
            cy.contains('label', 'Kode Produk').parent().find('input').type(prod.code);
            cy.contains('label', 'Nama Produk').parent().find('input').type('Produk Duplikat');
            cy.contains('label', 'Harga Perolehan (Rp)').parent().find('input').type('400000');
            cy.contains('label', 'Harga Jual (Rp)').parent().find('input').type('500000');
            cy.contains('label', 'Stok Awal').parent().find('input').type('2');
            cy.contains('button[type="submit"]', 'Simpan Produk').click();
          });
        cy.wait('@createDup').its('response.statusCode').should('eq', 409);
        cy.contains('Kode produk sudah terdaftar').should('be.visible');
        cy.contains('button', 'Batal').click();

        // 2. Hapus produk yang sudah punya mutasi -> ditolak Integrity Guard
        cy.intercept('GET', `**/api/products*search=${prod.code}*`).as('searchProd');
        cy.get(searchInputSelector).clear().type(prod.code, { delay: 0 });
        cy.wait('@searchProd');

        cy.intercept('DELETE', `**/api/products/${prod.id}`).as('delGuarded');
        cy.contains('tbody tr', prod.code).find('button[aria-label="Hapus"]').click();
        cy.contains('button', 'Ya, Hapus').click();
        cy.wait('@delGuarded').its('response.statusCode').should('eq', 400);
        cy.contains(
          'Produk memiliki riwayat mutasi/transaksi dan tidak boleh dihapus'
        ).should('be.visible');
      });
    });
  });
});
