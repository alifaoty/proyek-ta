/* global cy, describe, it, beforeEach, expect */

const API_BASE_URL = 'http://localhost:5000/api';

const ADMIN = {
  email: 'admin@tokobanvelg.com',
  password: 'password123',
};

const OWNER = {
  email: 'owner@tokobanvelg.com',
  password: 'password123',
};

describe('Modul 2: Master Produk (CRUD, Pencarian/Filter, Validasi Duplikasi & Harga)', () => {
  const uniqueCode = `CY-PROD-${Date.now()}`;
  const initialProductName = 'Ban Uji Cypress Tubeless';
  const updatedProductName = 'Ban Uji Cypress Tubeless Updated';
  let createdProductId = null;

  beforeEach(() => {
    cy.login(ADMIN.email, ADMIN.password);
  });

  it('PROD-01: Tambah produk baru valid lewat modal di /master-products dan tampil di tabel katalog', () => {
    cy.intercept('POST', '**/api/products').as('createProduct');
    cy.intercept('GET', '**/api/products*').as('getProducts');

    cy.visit('/master-products');
    cy.wait('@getProducts');
    cy.contains('h1', 'Master Produk').should('be.visible');

    cy.contains('button', 'Tambah Produk').click();

    cy.contains('h2', 'Tambah Produk Baru')
      .should('be.visible')
      .closest('form')
      .within(() => {
        cy.contains('label', 'Kode Produk')
          .parent()
          .find('input')
          .clear()
          .type(uniqueCode);

        cy.contains('label', 'Nama Produk')
          .parent()
          .find('input')
          .clear()
          .type(initialProductName);

        cy.contains('label', 'Kategori Produk')
          .parent()
          .find('select')
          .select('ban');

        cy.contains('label', 'Kondisi Produk')
          .parent()
          .find('select')
          .select('baru');

        cy.contains('label', 'Ukuran Ring')
          .parent()
          .find('select')
          .select('R16');

        cy.contains('label', 'Spesifikasi Produk')
          .parent()
          .find('input')
          .clear()
          .type('205/55 R16');

        cy.contains('label', 'Harga Perolehan (Rp)')
          .parent()
          .find('input')
          .clear()
          .type('500000')
          .should('have.value', '500.000');

        cy.contains('label', 'Harga Jual (Rp)')
          .parent()
          .find('input')
          .clear()
          .type('650000')
          .should('have.value', '650.000');

        cy.contains('label', 'Stok Awal')
          .parent()
          .find('input')
          .clear()
          .type('10');

        cy.contains('button[type="submit"]', 'Simpan Produk').click();
      });

    cy.wait('@createProduct').then(({ response }) => {
      expect(response.statusCode).to.eq(201);
      expect(response.body.success).to.eq(true);
      expect(response.body.data.code).to.eq(uniqueCode);
      createdProductId = response.body.data.id;
    });

    cy.contains('Produk berhasil ditambahkan.').should('be.visible');

    cy.contains('tbody tr', uniqueCode)
      .should('be.visible')
      .within(() => {
        cy.contains(initialProductName).should('be.visible');
        cy.contains('Ban').should('be.visible');
        cy.contains('Baru').should('be.visible');
        cy.contains('R16').should('be.visible');
        cy.contains('Rp 500.000').should('be.visible');
        cy.contains('Rp 650.000').should('be.visible');
        cy.contains('10 unit').should('be.visible');
        cy.contains('Tersedia').should('be.visible');
      });
  });

  it('PROD-02: Menolak penambahan produk dengan Kode SKU duplikat (409 Conflict)', () => {
    cy.intercept('POST', '**/api/products').as('createDuplicate');

    cy.visit('/master-products');
    cy.contains('button', 'Tambah Produk').click();

    cy.contains('h2', 'Tambah Produk Baru')
      .should('be.visible')
      .closest('form')
      .within(() => {
        cy.contains('label', 'Kode Produk')
          .parent()
          .find('input')
          .clear()
          .type(uniqueCode);

        cy.contains('label', 'Nama Produk')
          .parent()
          .find('input')
          .clear()
          .type('Produk Duplikat Uji');

        cy.contains('label', 'Harga Perolehan (Rp)')
          .parent()
          .find('input')
          .clear()
          .type('500000');

        cy.contains('label', 'Harga Jual (Rp)')
          .parent()
          .find('input')
          .clear()
          .type('650000');

        cy.contains('label', 'Stok Awal')
          .parent()
          .find('input')
          .clear()
          .type('5');

        cy.contains('button[type="submit"]', 'Simpan Produk').click();
      });

    cy.wait('@createDuplicate').then(({ response }) => {
      expect(response.statusCode).to.eq(409);
      expect(response.body.success).to.eq(false);
      expect(response.body.message).to.eq('Kode produk sudah terdaftar');
    });

    cy.contains('h2', 'Tambah Produk Baru')
      .closest('form')
      .within(() => {
        cy.contains('Kode produk sudah terdaftar').should('be.visible');
        cy.contains('button', 'Batal').click();
      });
  });

  it('PROD-03: Menolak Harga Jual lebih rendah dari Harga Perolehan melalui validasi UI maupun API (400 Bad Request)', () => {
    cy.visit('/master-products');
    cy.contains('button', 'Tambah Produk').click();

    // 1. Verifikasi validasi form di sisi UI
    cy.contains('h2', 'Tambah Produk Baru')
      .should('be.visible')
      .closest('form')
      .within(() => {
        cy.contains('label', 'Kode Produk')
          .parent()
          .find('input')
          .clear()
          .type(`${uniqueCode}-LOW`);

        cy.contains('label', 'Nama Produk')
          .parent()
          .find('input')
          .clear()
          .type('Produk Harga Jual Rendah');

        cy.contains('label', 'Harga Perolehan (Rp)')
          .parent()
          .find('input')
          .clear()
          .type('800000');

        cy.contains('label', 'Harga Jual (Rp)')
          .parent()
          .find('input')
          .clear()
          .type('700000');

        cy.contains('label', 'Stok Awal')
          .parent()
          .find('input')
          .clear()
          .type('4');

        cy.contains('button[type="submit"]', 'Simpan Produk').click();

        cy.contains(
          'Harga jual tidak boleh lebih rendah dari harga beli.'
        ).should('be.visible');
        cy.contains('button', 'Batal').click();
      });

    // 2. Verifikasi validasi di sisi Backend REST API langsung
    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/products`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          code: `${uniqueCode}-API-LOW`,
          name: 'Produk Harga Invalid API',
          category: 'ban',
          item_condition: 'baru',
          ring_size: 'R15',
          purchase_price: 800000,
          selling_price: 700000,
          current_stock: 4,
        },
        failOnStatusCode: false,
      }).then((response) => {
        expect(response.status).to.eq(400);
        expect(response.body.success).to.eq(false);
        expect(response.body.message).to.include(
          'Harga jual tidak boleh lebih rendah dari harga beli'
        );
      });
    });
  });

  it('PROD-04: Menguji pencarian uniqueCode beserta kombinasi filter kategori, ukuran ring, dan status stok', () => {
    cy.intercept('GET', '**/api/products*').as('initialProducts');
    cy.visit('/master-products');
    cy.wait('@initialProducts');

    cy.intercept('GET', '**/api/products*').as('filterReq');

    // Pencarian kode SKU unik (debounce 300ms)
    cy.get(
      'input[placeholder="Cari nama barang, kode SKU, atau ukuran ring..."]'
    )
      .clear()
      .type(uniqueCode, { delay: 0 });

    cy.wait('@filterReq')
      .its('request.url')
      .should('include', `search=${uniqueCode}`);
    cy.get('tbody tr').should('have.length', 1);
    cy.contains('tbody tr', uniqueCode).should('be.visible');

    // Kombinasi filter yang cocok: Tab Ban Baru + Ring R16 + Stok Tersedia
    cy.contains('button', 'Ban Baru').click();
    cy.wait('@filterReq').then(({ request }) => {
      expect(request.url).to.include('category=ban');
      expect(request.url).to.include('condition=baru');
    });

    cy.get('select[aria-label="Ukuran Ring"]').select('R16');
    cy.wait('@filterReq').its('request.url').should('include', 'ring_size=R16');

    cy.get('select[aria-label="Status Stok"]').select('available');
    cy.wait('@filterReq')
      .its('request.url')
      .should('include', 'stock_status=available');

    cy.get('tbody tr').should('have.length', 1);
    cy.contains('tbody tr', uniqueCode).should('be.visible');

    // Kombinasi filter yang tidak cocok (Velg Bekas) harus menyembunyikan produk tersebut
    cy.contains('button', 'Velg Bekas').click();
    cy.wait('@filterReq');
    cy.contains('tbody tr', uniqueCode).should('not.exist');
    cy.contains(
      'Belum ada data ban atau velg. Klik Tambah Produk untuk mengisi data.'
    ).should('be.visible');
  });

  it('PROD-05: Edit produk mengunci input Stok Fisik di UI serta mengabaikan manipulasi current_stock pada PUT API', () => {
    cy.intercept('GET', '**/api/products*').as('initialProducts');
    cy.visit('/master-products');
    cy.wait('@initialProducts');

    cy.get(
      'input[placeholder="Cari nama barang, kode SKU, atau ukuran ring..."]'
    )
      .clear()
      .type(uniqueCode, { delay: 0 });

    cy.contains('tbody tr', uniqueCode)
      .should('be.visible')
      .find('button[aria-label="Edit"]')
      .click();

    cy.intercept('PUT', '**/api/products/*').as('updateProduct');

    cy.contains('h2', 'Edit Produk')
      .should('be.visible')
      .closest('form')
      .within(() => {
        // Pastikan field stok fisik berstatus disabled & readOnly
        cy.contains('label', 'Stok Fisik (Terkunci)')
          .parent()
          .find('input')
          .should(($input) => {
            expect($input.prop('disabled')).to.eq(true);
            expect($input.prop('readOnly')).to.eq(true);
            expect($input.val()).to.eq('10');
          });

        cy.contains(
          'Perubahan stok hanya dapat dilakukan melalui menu Penerimaan Barang, Mutasi Keluar, atau Stok Opname.'
        ).should('be.visible');

        cy.contains('label', 'Nama Produk')
          .parent()
          .find('input')
          .clear()
          .type(updatedProductName);

        cy.contains('label', 'Harga Jual (Rp)')
          .parent()
          .find('input')
          .clear()
          .type('700000')
          .should('have.value', '700.000');

        cy.contains('button[type="submit"]', 'Simpan Produk').click();
      });

    cy.wait('@updateProduct').its('response.statusCode').should('eq', 200);
    cy.contains('Produk berhasil diperbarui.').should('be.visible');

    cy.contains('tbody tr', uniqueCode)
      .should('be.visible')
      .and('contain.text', updatedProductName)
      .and('contain.text', 'Rp 700.000')
      .and('contain.text', '10 unit');

    // Uji injeksi current_stock: 9999 melalui PUT /api/products/:id secara langsung
    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      expect(createdProductId).to.be.a('number');

      cy.request({
        method: 'PUT',
        url: `${API_BASE_URL}/products/${createdProductId}`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          code: uniqueCode,
          name: updatedProductName,
          category: 'ban',
          item_condition: 'baru',
          ring_size: 'R16',
          purchase_price: 500000,
          selling_price: 700000,
          current_stock: 9999,
        },
      }).then((putRes) => {
        expect(putRes.status).to.eq(200);
        expect(putRes.body.data.current_stock).to.eq(10);
      });
    });
  });

  it('PROD-07: Integrity Guard menolak penghapusan produk yang sudah memiliki riwayat mutasi/transaksi (400 Bad Request)', () => {
    // Ambil produk yang sudah tercatat di stock_mutation_logs (atau buat 1 data mutasi bila DB masih kosong)
    cy.apiLogin(OWNER.email, OWNER.password)
      .then((ownerToken) => {
        return cy
          .request({
            method: 'GET',
            url: `${API_BASE_URL}/inventory/mutations?limit=1`,
            headers: { Authorization: `Bearer ${ownerToken}` },
          })
          .then((mutRes) => {
            if (mutRes.body.data && mutRes.body.data.length > 0) {
              return {
                id: mutRes.body.data[0].product_id,
                code: mutRes.body.data[0].product_code,
              };
            }

            const guardCode = `CY-GUARD-${Date.now()}`;
            return cy
              .request({
                method: 'POST',
                url: `${API_BASE_URL}/products`,
                headers: { Authorization: `Bearer ${ownerToken}` },
                body: {
                  code: guardCode,
                  name: 'Produk Uji Integrity Guard',
                  category: 'ban',
                  item_condition: 'baru',
                  ring_size: 'R15',
                  purchase_price: 400000,
                  selling_price: 500000,
                  current_stock: 2,
                },
              })
              .then((prodRes) => {
                const guardId = prodRes.body.data.id;
                return cy
                  .request({
                    method: 'POST',
                    url: `${API_BASE_URL}/inventory/outbound`,
                    headers: { Authorization: `Bearer ${ownerToken}` },
                    body: {
                      product_id: guardId,
                      quantity: 1,
                      reason: 'pemakaian_internal',
                      notes: 'Data uji Integrity Guard Cypress',
                    },
                  })
                  .then(() => ({ id: guardId, code: guardCode }));
              });
          });
      })
      .then((guardedProduct) => {
        cy.intercept('GET', '**/api/products*').as('initialProducts');
        cy.visit('/master-products');
        cy.wait('@initialProducts');

        cy.get(
          'input[placeholder="Cari nama barang, kode SKU, atau ukuran ring..."]'
        )
          .clear()
          .type(guardedProduct.code, { delay: 0 });

        cy.contains('tbody tr', guardedProduct.code)
          .should('be.visible')
          .find('button[aria-label="Hapus"]')
          .click();

        cy.intercept('DELETE', `**/api/products/${guardedProduct.id}`).as(
          'deleteGuardedProduct'
        );

        cy.contains('h2', 'Hapus Produk?').should('be.visible');
        cy.contains('button', 'Ya, Hapus').click();

        cy.wait('@deleteGuardedProduct').then(({ response }) => {
          expect(response.statusCode).to.eq(400);
          expect(response.body.success).to.eq(false);
          expect(response.body.message).to.eq(
            'Produk memiliki riwayat mutasi/transaksi dan tidak boleh dihapus'
          );
        });

        cy.contains(
          'Produk memiliki riwayat mutasi/transaksi dan tidak boleh dihapus'
        ).should('be.visible');
        cy.contains('tbody tr', guardedProduct.code).should('be.visible');
      });
  });

  it('PROD-06: Menghapus produk uji uniqueCode yang belum memiliki riwayat mutasi hingga bersih dari tabel (200 OK)', () => {
    cy.intercept('GET', '**/api/products*').as('initialProducts');
    cy.visit('/master-products');
    cy.wait('@initialProducts');

    cy.get(
      'input[placeholder="Cari nama barang, kode SKU, atau ukuran ring..."]'
    )
      .clear()
      .type(uniqueCode, { delay: 0 });

    cy.contains('tbody tr', uniqueCode)
      .should('be.visible')
      .find('button[aria-label="Hapus"]')
      .click();

    cy.intercept('DELETE', '**/api/products/*').as('deleteTestProduct');

    cy.contains('h2', 'Hapus Produk?').should('be.visible');
    cy.contains(uniqueCode).should('be.visible');
    cy.contains('button', 'Ya, Hapus').click();

    cy.wait('@deleteTestProduct').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.body.success).to.eq(true);
    });

    cy.contains('Produk berhasil dihapus.').should('be.visible');
    cy.contains('tbody tr', uniqueCode).should('not.exist');
  });
});
