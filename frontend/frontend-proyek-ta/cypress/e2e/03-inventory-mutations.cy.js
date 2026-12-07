/* global cy, describe, it, before, beforeEach, expect */

const API_BASE_URL = 'http://localhost:5000/api';

const ADMIN = {
  email: 'admin@tokobanvelg.com',
  password: 'password123',
};

const OWNER = {
  email: 'owner@tokobanvelg.com',
  password: 'password123',
};

describe('Modul 3: Mutasi Persediaan (Inbound, Outbound Non-Penjualan & Validasi Stok)', () => {
  const ts = Date.now();
  const productA = {
    id: null,
    code: `CY-INV-A-${ts}`,
    name: 'Ban Uji Mutasi Inbound A',
  };
  const productB = {
    id: null,
    code: `CY-INV-B-${ts}`,
    name: 'Velg Uji Mutasi Inbound B',
  };
  let savedReceiptNumber = null;

  before(() => {
    // Setup 2 produk uji idempoten dengan stok awal masing-masing 10 unit
    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/products`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          code: productA.code,
          name: productA.name,
          category: 'ban',
          item_condition: 'baru',
          ring_size: 'R15',
          specification: '195/65 R15',
          purchase_price: 450000,
          selling_price: 600000,
          current_stock: 10,
        },
      }).then((resA) => {
        expect(resA.status).to.eq(201);
        productA.id = resA.body.data.id;
      });

      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/products`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          code: productB.code,
          name: productB.name,
          category: 'velg',
          item_condition: 'baru',
          ring_size: 'R17',
          specification: '17x7.5 PCD 5x114',
          purchase_price: 1200000,
          selling_price: 1550000,
          current_stock: 10,
        },
      }).then((resB) => {
        expect(resB.status).to.eq(201);
        productB.id = resB.body.data.id;
      });
    });
  });

  beforeEach(() => {
    cy.login(ADMIN.email, ADMIN.password);
  });

  it('INV-01: Mencatat penerimaan barang masuk (Inbound) multi-baris dan memperbarui stok di /master-products', () => {
    cy.intercept('GET', '**/api/products*').as('loadInboundProducts');
    cy.intercept('POST', '**/api/inventory/inbound').as('createInbound');

    cy.visit('/inventory/inbound');
    cy.wait('@loadInboundProducts');
    cy.contains('h1', 'Penerimaan Barang').should('be.visible');

    // Isi header nota penerimaan
    cy.get('input[placeholder="PT Gajah Tunggal Perkasa"]')
      .clear()
      .type('PT Mitra Ban Nusantara');
    cy.get('input[type="date"]').clear().type('2026-12-07');
    cy.get('input[placeholder="Opsional"]')
      .clear()
      .type('Restock rutin pengujian E2E Cypress');

    // Tambah baris ke-2
    cy.contains('button', 'Tambah Baris Barang').click();
    cy.get('tbody tr').should('have.length', 2);

    // Baris ke-1: Produk Uji A (qty 5 -> stok 10 + 5 = 15)
    cy.get('tbody tr')
      .eq(0)
      .within(() => {
        cy.get('select').select(String(productA.id));
        cy.get('input[type="number"]').clear().type('5');
      });

    // Baris ke-2: Produk Uji B (qty 3 -> stok 10 + 3 = 13)
    cy.get('tbody tr')
      .eq(1)
      .within(() => {
        cy.get('select').select(String(productB.id));
        cy.get('input[type="number"]').clear().type('3');
      });

    // Submit form lewat tombol di InboundSummaryBar
    cy.contains('button[type="submit"]', 'Bukukan Penerimaan Barang').click();

    cy.wait('@createInbound').then(({ response }) => {
      expect(response.statusCode).to.eq(201);
      expect(response.body.success).to.eq(true);
      expect(response.body.data.receipt_number).to.match(/^INB-/);
      savedReceiptNumber = response.body.data.receipt_number;
    });

    cy.contains('Penerimaan barang masuk berhasil dibukukan.').should(
      'be.visible'
    );

    // Verifikasi pembaruan stok di halaman /master-products (A = 15 unit, B = 13 unit)
    cy.intercept('GET', '**/api/products*').as('loadMasterProducts');
    cy.visit('/master-products');
    cy.wait('@loadMasterProducts');

    const searchSelector =
      'input[placeholder="Cari nama barang, kode SKU, atau ukuran ring..."]';

    cy.get(searchSelector).clear().type(productA.code, { delay: 0 });
    cy.contains('tbody tr', productA.code)
      .should('be.visible')
      .and('contain.text', '15 unit');

    cy.get(searchSelector).clear().type(productB.code, { delay: 0 });
    cy.contains('tbody tr', productB.code)
      .should('be.visible')
      .and('contain.text', '13 unit');
  });

  it('INV-02: Menolak form Inbound kosong di UI serta menolak duplikasi nomor surat jalan via API (409 Conflict)', () => {
    cy.intercept('GET', '**/api/products*').as('loadInboundProducts');
    cy.visit('/inventory/inbound');
    cy.wait('@loadInboundProducts');

    // 1. Submit kosong tanpa mengisi Nama Supplier dan tanpa memilih produk
    cy.contains('button[type="submit"]', 'Bukukan Penerimaan Barang').click();

    cy.contains('Nama supplier wajib diisi.').should('be.visible');
    cy.contains('Produk wajib dipilih.').should('be.visible');
    cy.contains('Kuantitas harus bilangan bulat lebih dari 0.').should(
      'be.visible'
    );

    // 2. Uji duplikasi nomor surat jalan (receipt_number) yang sudah terdaftar via REST API
    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      const duplicateReceipt = savedReceiptNumber || `INB-DUP-${ts}`;

      // Jika INV-02 dijalankan terpisah, pastikan nomor referensi sudah ada terlebih dahulu
      const ensureReceipt = savedReceiptNumber
        ? cy.wrap(duplicateReceipt)
        : cy
            .request({
              method: 'POST',
              url: `${API_BASE_URL}/inventory/inbound`,
              headers: { Authorization: `Bearer ${adminToken}` },
              body: {
                receipt_number: duplicateReceipt,
                supplier_name: 'PT Supplier Awal',
                received_date: '2026-12-07',
                items: [
                  {
                    product_id: productB.id,
                    quantity: 1,
                    purchase_price: 1200000,
                  },
                ],
              },
            })
            .then(() => duplicateReceipt);

      ensureReceipt.then((receiptNo) => {
        cy.request({
          method: 'POST',
          url: `${API_BASE_URL}/inventory/inbound`,
          headers: { Authorization: `Bearer ${adminToken}` },
          body: {
            receipt_number: receiptNo,
            supplier_name: 'PT Supplier Duplikat',
            received_date: '2026-12-07',
            items: [
              {
                product_id: productB.id,
                quantity: 1,
                purchase_price: 1200000,
              },
            ],
          },
          failOnStatusCode: false,
        }).then((dupRes) => {
          expect(dupRes.status).to.eq(409);
          expect(dupRes.body.success).to.eq(false);
          expect(dupRes.body.message).to.eq(
            'Nomor penerimaan sudah terdaftar'
          );
        });
      });
    });
  });

  it('INV-03: Mencatat mutasi keluar non-penjualan (Outbound) valid dan mengurangi stok produk A menjadi 13', () => {
    cy.intercept('GET', '**/api/products*').as('loadOutboundProducts');
    cy.intercept('POST', '**/api/inventory/outbound').as('createOutbound');

    cy.visit('/inventory/outbound');
    cy.wait('@loadOutboundProducts');
    cy.contains('h1', 'Mutasi Persediaan').should('be.visible');

    cy.get('form').within(() => {
      cy.contains('label', 'Produk')
        .parent()
        .find('select')
        .select(String(productA.id));

      cy.contains('Sisa Stok Fisik:').should('contain.text', '15');

      cy.contains('label', 'Kuantitas Keluar')
        .parent()
        .find('input[type="number"]')
        .clear()
        .type('2');

      // Pilih alasan retur_rusak ("Retur Rusak / Cacat Pabrik")
      cy.contains('[role="radio"]', 'Retur Rusak / Cacat Pabrik')
        .click()
        .should('have.attr', 'aria-checked', 'true');

      cy.get('textarea[placeholder*="Dinding ban benjol"]')
        .clear()
        .type('Retur ban cacat produksi untuk pengujian E2E Cypress');

      cy.contains('button[type="submit"]', 'Simpan Mutasi Keluar').click();
    });

    cy.wait('@createOutbound').then(({ response }) => {
      expect(response.statusCode).to.eq(201);
      expect(response.body.success).to.eq(true);
      expect(response.body.data.reference_number).to.match(/^OUT-/);
      expect(response.body.data.stock_after).to.eq(13);
    });

    cy.contains('Pengeluaran barang non-penjualan berhasil dicatat.')
      .should('be.visible')
      .and('contain.text', 'sisa stok: 13');

    // Pastikan stok produk A di katalog /master-products kini menjadi 13 unit
    cy.intercept('GET', '**/api/products*').as('loadMasterProducts');
    cy.visit('/master-products');
    cy.wait('@loadMasterProducts');

    cy.get(
      'input[placeholder="Cari nama barang, kode SKU, atau ukuran ring..."]'
    )
      .clear()
      .type(productA.code, { delay: 0 });

    cy.contains('tbody tr', productA.code)
      .should('be.visible')
      .and('contain.text', '13 unit');
  });

  it('INV-04: Menolak Outbound melebihi sisa stok fisik di UI (tombol disabled) maupun via API (400 Bad Request)', () => {
    cy.intercept('GET', '**/api/products*').as('loadOutboundProducts');
    cy.visit('/inventory/outbound');
    cy.wait('@loadOutboundProducts');

    // 1. Verifikasi proteksi overStock di UI (stok produk A saat ini = 13, input = 99)
    cy.get('form').within(() => {
      cy.contains('label', 'Produk')
        .parent()
        .find('select')
        .select(String(productA.id));

      cy.contains('Sisa Stok Fisik:').should('contain.text', '13');

      cy.contains('label', 'Kuantitas Keluar')
        .parent()
        .find('input[type="number"]')
        .clear()
        .type('99');

      cy.contains(
        'Kuantitas keluar melebihi sisa stok fisik (13 unit).'
      ).should('be.visible');

      cy.contains('[role="radio"]', 'Retur Rusak / Cacat Pabrik').click();

      cy.contains('button[type="submit"]', 'Simpan Mutasi Keluar').should(
        'be.disabled'
      );
    });

    // 2. Verifikasi penolakan langsung di Backend API & pastikan stok tetap utuh di 13
    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/inventory/outbound`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          product_id: productA.id,
          quantity: 99,
          reason: 'retur_rusak',
          notes: 'Uji negatif melebihi stok via API',
        },
        failOnStatusCode: false,
      }).then((outRes) => {
        expect(outRes.status).to.eq(400);
        expect(outRes.body.success).to.eq(false);
        expect(outRes.body.message).to.include(
          'Stok tidak mencukupi untuk mutasi keluar. Sisa stok: 13 unit.'
        );
      });

      cy.request({
        method: 'GET',
        url: `${API_BASE_URL}/products/${productA.id}`,
        headers: { Authorization: `Bearer ${adminToken}` },
      }).then((prodRes) => {
        expect(prodRes.status).to.eq(200);
        expect(prodRes.body.data.current_stock).to.eq(13);
      });
    });
  });

  it('INV-05: Membatasi visibilitas Tabel Riwayat Kartu Stok (tidak dirender bagi Admin, tampil lengkap bagi Owner)', () => {
    // 1. Login sebagai Admin (dari beforeEach) -> MutationHistoryTable tidak boleh ada di DOM
    cy.intercept('GET', '**/api/products*').as('loadAdminOutbound');
    cy.visit('/inventory/outbound');
    cy.wait('@loadAdminOutbound');

    cy.contains('h1', 'Mutasi Persediaan').should('be.visible');
    cy.contains('Form Mutasi Keluar (Non-Penjualan)').should('be.visible');
    cy.contains('h2', 'Riwayat Log Mutasi Persediaan').should('not.exist');

    // 2. Beralih sesi login ke Owner -> MutationHistoryTable wajib tampil & memicu GET /api/inventory/mutations
    cy.login(OWNER.email, OWNER.password);

    cy.intercept('GET', '**/api/inventory/mutations*').as('getOwnerMutations');
    cy.visit('/inventory/outbound');

    cy.wait('@getOwnerMutations').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.body.success).to.eq(true);
      expect(response.body.data).to.be.an('array');
    });

    cy.contains('h2', 'Riwayat Log Mutasi Persediaan').should('be.visible');
    cy.contains('tbody tr', productA.code)
      .should('be.visible')
      .and('contain.text', '13 unit');
  });
});
