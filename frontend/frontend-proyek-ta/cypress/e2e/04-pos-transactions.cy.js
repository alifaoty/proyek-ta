/* global cy, describe, it, before, beforeEach, expect */

const API_BASE_URL = 'http://localhost:5000/api';

const ADMIN = {
  email: 'admin@tokobanvelg.com',
  password: 'password123',
};

describe('Modul 4: Transaksi Kasir POS (Tunai, QRIS, Diskon, Stok & Anti-Price Tampering)', () => {
  const ts = Date.now();
  const posProduct = {
    id: null,
    code: `CY-POS-${ts}`,
    name: 'Ban Uji Kasir POS',
    purchasePrice: 400000,
    sellingPrice: 500000,
    initialStock: 20,
  };

  const searchInputSelector =
    'input[placeholder="Cari nama barang, kode SKU, atau ukuran ring..."]';

  before(() => {
    // Setup 1 produk uji idempoten khusus POS dengan harga jual Rp 500.000 dan stok awal 20 unit
    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/products`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          code: posProduct.code,
          name: posProduct.name,
          category: 'ban',
          item_condition: 'baru',
          ring_size: 'R15',
          specification: '195/65 R15',
          purchase_price: posProduct.purchasePrice,
          selling_price: posProduct.sellingPrice,
          current_stock: posProduct.initialStock,
        },
      }).then((res) => {
        expect(res.status).to.eq(201);
        posProduct.id = res.body.data.id;
      });
    });
  });

  beforeEach(() => {
    cy.login(ADMIN.email, ADMIN.password);
  });

  it('POS-01: Checkout Pembayaran Tunai (Cash), menampilkan struk kembalian Rp 100.000, dan mengurangi stok menjadi 19', () => {
    cy.intercept('GET', '**/api/products*').as('loadPosCatalog');
    cy.intercept('POST', '**/api/transactions').as('cashCheckout');

    cy.visit('/pos');
    cy.wait('@loadPosCatalog');
    cy.contains('h1', 'Penjualan (POS)').should('be.visible');

    // Cari produk uji dan klik kartu produk untuk masuk ke keranjang (qty 1)
    cy.get(searchInputSelector).clear().type(posProduct.code, { delay: 0 });
    cy.contains('button', posProduct.code)
      .should('be.visible')
      .and('contain.text', 'Stok: 20')
      .click();

    cy.contains('1 jenis (1 unit)').should('be.visible');
    cy.contains('Total Tagihan').parent().should('contain.text', 'Rp 500.000');

    // Buka CashPaymentModal dan masukkan uang diterima Rp 600.000
    cy.contains('button', 'Bayar Tunai').click();

    cy.intercept('GET', '**/api/products*').as('reloadCatalogAfterCash');

    cy.contains('h2', 'Pembayaran Tunai')
      .should('be.visible')
      .closest('form')
      .within(() => {
        cy.contains('label', 'Nominal Uang Diterima (Rp)')
          .parent()
          .find('input')
          .clear()
          .type('600000')
          .should('have.value', '600.000');

        cy.contains('Uang Kembalian')
          .parent()
          .should('contain.text', 'Rp 100.000');

        cy.contains(
          'button[type="submit"]',
          'Proses Pembayaran & Cetak Nota'
        ).click();
      });

    cy.wait('@cashCheckout').then(({ response }) => {
      expect(response.statusCode).to.eq(201);
      expect(response.body.success).to.eq(true);
      expect(response.body.data.invoice_code).to.match(/^INV-/);
      expect(response.body.data.payment_method).to.eq('cash');
      expect(response.body.data.payment_status).to.eq('settlement');
      expect(response.body.data.grand_total).to.eq(500000);
      expect(response.body.data.paid_amount).to.eq(600000);
      expect(response.body.data.change_amount).to.eq(100000);
    });

    cy.wait('@reloadCatalogAfterCash');

    // Verifikasi ReceiptModal tampil akurat
    cy.contains('Transaksi Berhasil Diproses').should('be.visible');
    cy.get('#pos-receipt-printable').within(() => {
      cy.contains(/INV-/).should('be.visible');
      cy.contains(posProduct.name).should('be.visible');
      cy.contains('TOTAL').parent().should('contain.text', 'Rp 500.000');
      cy.contains('Tunai Diterima')
        .parent()
        .should('contain.text', 'Rp 600.000');
      cy.contains('Kembalian').parent().should('contain.text', 'Rp 100.000');
    });

    // Tutup modal struk dan pastikan keranjang kosong & stok kartu produk berkurang menjadi 19
    cy.contains('button', 'Transaksi Baru').click();
    cy.get('#pos-receipt-printable').should('not.exist');
    cy.contains('Keranjang Kasir Kosong').should('be.visible');
    cy.contains('button', posProduct.code).should('contain.text', 'Stok: 19');
  });

  it('POS-02: Checkout dengan Diskon valid Rp 50.000 berhasil, serta menolak diskon melebihi subtotal via API (400 Bad Request)', () => {
    cy.intercept('GET', '**/api/products*').as('loadPosCatalog');
    cy.intercept('POST', '**/api/transactions').as('discountCheckout');

    cy.visit('/pos');
    cy.wait('@loadPosCatalog');

    cy.get(searchInputSelector).clear().type(posProduct.code, { delay: 0 });
    cy.contains('button', posProduct.code)
      .should('contain.text', 'Stok: 19')
      .click();

    // Isi Diskon (Rp) = 50.000 -> Total Tagihan menjadi Rp 450.000
    cy.get('#pos-discount')
      .clear()
      .type('50000')
      .should('have.value', '50.000');

    cy.contains('Total Tagihan').parent().should('contain.text', 'Rp 450.000');

    cy.contains('button', 'Bayar Tunai').click();

    cy.intercept('GET', '**/api/products*').as('reloadAfterDiscount');

    cy.contains('h2', 'Pembayaran Tunai')
      .should('be.visible')
      .closest('form')
      .within(() => {
        cy.contains('label', 'Nominal Uang Diterima (Rp)')
          .parent()
          .find('input')
          .clear()
          .type('500000')
          .should('have.value', '500.000');

        cy.contains('Uang Kembalian')
          .parent()
          .should('contain.text', 'Rp 50.000');

        cy.contains(
          'button[type="submit"]',
          'Proses Pembayaran & Cetak Nota'
        ).click();
      });

    cy.wait('@discountCheckout').then(({ response }) => {
      expect(response.statusCode).to.eq(201);
      expect(response.body.data.subtotal).to.eq(500000);
      expect(response.body.data.discount).to.eq(50000);
      expect(response.body.data.grand_total).to.eq(450000);
      expect(response.body.data.change_amount).to.eq(50000);
    });

    cy.wait('@reloadAfterDiscount');

    cy.get('#pos-receipt-printable').within(() => {
      cy.contains('Diskon').parent().should('contain.text', 'Rp 50.000');
      cy.contains('TOTAL').parent().should('contain.text', 'Rp 450.000');
      cy.contains('Kembalian').parent().should('contain.text', 'Rp 50.000');
    });

    cy.contains('button', 'Transaksi Baru').click();
    cy.contains('button', posProduct.code).should('contain.text', 'Stok: 18');

    // Uji negatif tembak API langsung dengan discount melebihi subtotal (9999999 > 500000)
    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/transactions`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          payment_method: 'cash',
          discount: 9999999,
          paid_amount: 500000,
          items: [
            {
              product_id: posProduct.id,
              quantity: 1,
              unit_price: posProduct.sellingPrice,
            },
          ],
        },
        failOnStatusCode: false,
      }).then((res) => {
        expect(res.status).to.eq(400);
        expect(res.body.success).to.eq(false);
        expect(res.body.message).to.eq(
          'Diskon tidak boleh melebihi subtotal belanja.'
        );
      });
    });
  });

  it('POS-03: Menolak pembayaran tunai yang lebih kecil dari total tagihan di UI (tombol disabled) maupun via API (400 Bad Request)', () => {
    cy.intercept('GET', '**/api/products*').as('loadPosCatalog');
    cy.visit('/pos');
    cy.wait('@loadPosCatalog');

    cy.get(searchInputSelector).clear().type(posProduct.code, { delay: 0 });
    cy.contains('button', posProduct.code).click();

    cy.contains('button', 'Bayar Tunai').click();

    // 1. Verifikasi UI CashPaymentModal saat uang diterima kurang (100.000 < 500.000)
    cy.contains('h2', 'Pembayaran Tunai')
      .should('be.visible')
      .closest('form')
      .within(() => {
        cy.contains('label', 'Nominal Uang Diterima (Rp)')
          .parent()
          .find('input')
          .clear()
          .type('100000')
          .should('have.value', '100.000');

        cy.contains('Kekurangan Bayar')
          .should('be.visible')
          .parent()
          .should('contain.text', 'Rp 400.000');

        cy.contains(
          'button[type="submit"]',
          'Proses Pembayaran & Cetak Nota'
        ).should('be.disabled');

        cy.contains('button', 'Batal').click();
      });

    // 2. Verifikasi penolakan langsung di Backend API dengan paid_amount: 100000
    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/transactions`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          payment_method: 'cash',
          discount: 0,
          paid_amount: 100000,
          items: [
            {
              product_id: posProduct.id,
              quantity: 1,
              unit_price: posProduct.sellingPrice,
            },
          ],
        },
        failOnStatusCode: false,
      }).then((res) => {
        expect(res.status).to.eq(400);
        expect(res.body.success).to.eq(false);
        expect(res.body.message).to.eq(
          'Uang pembayaran tunai kurang dari total belanja.'
        );
      });
    });
  });

  it('POS-04: Checkout Pembayaran QRIS menerbitkan tagihan berstatus pending, menampilkan ReceiptModal, dan mengurangi stok', () => {
    cy.intercept('GET', '**/api/products*').as('loadPosCatalog');
    cy.intercept('POST', '**/api/transactions/charge-qris').as('qrisCheckout');

    cy.visit('/pos');
    cy.wait('@loadPosCatalog');

    cy.get(searchInputSelector).clear().type(posProduct.code, { delay: 0 });
    cy.contains('button', posProduct.code)
      .should('contain.text', 'Stok: 18')
      .click();

    cy.intercept('GET', '**/api/products*').as('reloadAfterQris');

    cy.contains('button', 'Bayar Nontunai').click();

    cy.wait('@qrisCheckout').then(({ response }) => {
      expect(response.statusCode).to.eq(201);
      expect(response.body.success).to.eq(true);
      expect(response.body.data.invoice_code).to.match(/^INV-/);
      expect(response.body.data.payment_method).to.eq('qris');
      expect(response.body.data.payment_status).to.eq('pending');
      expect(response.body.data.grand_total).to.eq(500000);
      expect(response.body.data.qr_string).to.be.a('string').and.not.be.empty;
    });

    cy.wait('@reloadAfterQris');

    // Verifikasi ReceiptModal khusus QRIS
    cy.contains('Tagihan QRIS Diterbitkan').should('be.visible');
    cy.contains('Menunggu').should('be.visible');
    cy.get('#pos-receipt-printable').within(() => {
      cy.contains('Scan QRIS Sandbox Berikut').should('be.visible');
      cy.contains('TOTAL').parent().should('contain.text', 'Rp 500.000');
    });

    // Tutup modal struk dan pastikan stok berkurang dari 18 menjadi 17
    cy.contains('button', 'Transaksi Baru').click();
    cy.contains('button', posProduct.code).should('contain.text', 'Stok: 17');
  });

  it('POS-05: Mencegah kuantitas keranjang melebihi sisa stok tersedia serta mengunci tombol bayar saat keranjang tidak valid', () => {
    cy.intercept('GET', '**/api/products*').as('loadPosCatalog');
    cy.visit('/pos');
    cy.wait('@loadPosCatalog');

    // Saat keranjang kosong, kedua tombol pembayaran wajib terkunci (disabled)
    cy.contains('button', 'Bayar Tunai').should('be.disabled');
    cy.contains('button', 'Bayar Nontunai').should('be.disabled');

    // Tambahkan produk uji (sisa stok saat ini = 17 unit)
    cy.get(searchInputSelector).clear().type(posProduct.code, { delay: 0 });
    cy.contains('button', posProduct.code)
      .should('contain.text', 'Stok: 17')
      .click();

    // Coba input kuantitas 99 pada stepper keranjang -> otomatis tertahan di batas stok maksimum (17) & muncul peringatan
    cy.get('input[type="number"][max="17"]')
      .type('{selectall}99')
      .should('have.value', '17');

    cy.contains(
      `Kuantitas ${posProduct.name} melebihi stok fisik (17 unit).`
    ).should('be.visible');

    // Klik kartu produk sekali lagi saat sudah mencapai batas 17 -> tetap tertahan di 17x & tampil peringatan batas maksimum
    cy.contains('button', posProduct.code).click();
    cy.contains('button', posProduct.code).should(
      'contain.text',
      '17x di keranjang'
    );
    cy.contains(
      `Stok ${posProduct.name} tersisa 17 unit (batas maksimum tercapai).`
    ).should('be.visible');

    // Uji tembak API langsung dengan kuantitas melebihi stok (99 > 17) -> ditolak 400 Bad Request
    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/transactions`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          payment_method: 'cash',
          discount: 0,
          paid_amount: 50000000,
          items: [
            {
              product_id: posProduct.id,
              quantity: 99,
              unit_price: posProduct.sellingPrice,
            },
          ],
        },
        failOnStatusCode: false,
      }).then((res) => {
        expect(res.status).to.eq(400);
        expect(res.body.success).to.eq(false);
        expect(res.body.message).to.include('tidak mencukupi');
      });
    });
  });

  it('POS-06: Keamanan Anti-Price Tampering mengabaikan manipulasi unit_price: 1 pada transaksi Tunai maupun QRIS', () => {
    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      // (a) Manipulasi unit_price: 1 dengan paid_amount: 1 -> wajib ditolak 400 karena harga asli DB adalah Rp 500.000
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/transactions`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          payment_method: 'cash',
          discount: 0,
          paid_amount: 1,
          items: [
            {
              product_id: posProduct.id,
              quantity: 1,
              unit_price: 1,
            },
          ],
        },
        failOnStatusCode: false,
      }).then((tamperLowPaidRes) => {
        expect(tamperLowPaidRes.status).to.eq(400);
        expect(tamperLowPaidRes.body.success).to.eq(false);
        expect(tamperLowPaidRes.body.message).to.eq(
          'Uang pembayaran tunai kurang dari total belanja.'
        );
      });

      // (b) Manipulasi unit_price: 1 pada Tunai dengan paid_amount: 500000 -> 201 Created dengan grand_total tetap 500000 (change_amount: 0)
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/transactions`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          payment_method: 'cash',
          discount: 0,
          paid_amount: 500000,
          items: [
            {
              product_id: posProduct.id,
              quantity: 1,
              unit_price: 1,
            },
          ],
        },
      }).then((tamperCashRes) => {
        expect(tamperCashRes.status).to.eq(201);
        expect(tamperCashRes.body.data.subtotal).to.eq(500000);
        expect(tamperCashRes.body.data.grand_total).to.eq(500000);
        expect(tamperCashRes.body.data.change_amount).to.eq(0);

        // Verifikasi juga detail item tersimpan di DB tetap memakai unit_price Rp 500.000
        const trxId = tamperCashRes.body.data.id;
        cy.request({
          method: 'GET',
          url: `${API_BASE_URL}/transactions/${trxId}`,
          headers: { Authorization: `Bearer ${adminToken}` },
        }).then((detailRes) => {
          expect(detailRes.status).to.eq(200);
          expect(detailRes.body.data.items[0].unit_price).to.eq(500000);
          expect(detailRes.body.data.items[0].subtotal).to.eq(500000);
        });
      });

      // (c) Manipulasi unit_price: 1 pada endpoint charge-qris -> 201 Created dengan grand_total tetap 500000
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/transactions/charge-qris`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          payment_method: 'qris',
          discount: 0,
          items: [
            {
              product_id: posProduct.id,
              quantity: 1,
              unit_price: 1,
            },
          ],
        },
      }).then((tamperQrisRes) => {
        expect(tamperQrisRes.status).to.eq(201);
        expect(tamperQrisRes.body.data.subtotal).to.eq(500000);
        expect(tamperQrisRes.body.data.grand_total).to.eq(500000);
      });
    });
  });
});
