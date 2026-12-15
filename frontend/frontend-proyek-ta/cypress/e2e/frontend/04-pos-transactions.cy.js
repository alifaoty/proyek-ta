/* global cy, describe, it, beforeEach */

describe('Frontend E2E — UC-04: POS & Integrasi Payment Gateway', () => {
  const searchInputSelector =
    'input[placeholder="Cari nama barang, kode SKU, atau ukuran ring..."]';

  beforeEach(() => {
    cy.loginUI('admin');
  });

  it('[TC-FE-10] Checkout POS Tunai dengan diskon menampilkan struk kembalian dan mengurangi stok (positif)', () => {
    cy.apiLogin('admin').then((token) => {
      cy.createTestProduct(token, {
        purchase_price: 400000,
        selling_price: 500000,
        current_stock: 10,
      }).then((prod) => {
        cy.intercept('GET', '**/api/products*').as('loadPosCatalog');
        cy.intercept('POST', '**/api/transactions').as('cashCheckout');

        cy.visit('/pos');
        cy.wait('@loadPosCatalog');

        cy.get(searchInputSelector).clear().type(prod.code, { delay: 0 });
        cy.contains('button', prod.code).should('contain.text', 'Stok: 10').click();

        // Diskon Rp 50.000 -> Total Rp 450.000
        cy.get('#pos-discount').clear().type('50000');
        cy.contains('Total Tagihan').parent().should('contain.text', 'Rp 450.000');

        cy.contains('button', 'Bayar Tunai').click();
        cy.intercept('GET', '**/api/products*').as('reloadCatalog');

        cy.contains('h2', 'Pembayaran Tunai')
          .closest('form')
          .within(() => {
            cy.contains('label', 'Nominal Uang Diterima (Rp)')
              .parent()
              .find('input')
              .clear()
              .type('500000');
            cy.contains('Uang Kembalian')
              .parent()
              .should('contain.text', 'Rp 50.000');
            cy.contains(
              'button[type="submit"]',
              'Proses Pembayaran & Cetak Nota'
            ).click();
          });

        cy.wait('@cashCheckout').its('response.statusCode').should('eq', 201);
        cy.wait('@reloadCatalog');

        cy.get('#pos-receipt-printable').within(() => {
          cy.contains(prod.name).should('be.visible');
          cy.contains('TOTAL').parent().should('contain.text', 'Rp 450.000');
          cy.contains('Kembalian').parent().should('contain.text', 'Rp 50.000');
        });

        cy.contains('button', 'Transaksi Baru').click();
        cy.contains('button', prod.code).should('contain.text', 'Stok: 9');
      });
    });
  });

  it('[TC-FE-11] Checkout Non-Tunai (Xendit) dapat dibatalkan saat pending dan otomatis cetak struk saat lunas (positif)', () => {
    cy.env(['XENDIT_WEBHOOK_TOKEN'], { log: false }).then(
      ({ XENDIT_WEBHOOK_TOKEN: webhookToken }) => {
        cy.apiLogin('admin').then((token) => {
          cy.createTestProduct(token, {
            purchase_price: 400000,
            selling_price: 500000,
            current_stock: 10,
          }).then((prod) => {
            cy.intercept('GET', '**/api/products*').as('loadPosCatalog');
            cy.intercept('POST', '**/api/transactions/charge-qris').as('qrisCheckout');
            cy.intercept('POST', '**/api/transactions/*/cancel').as('cancelQris');

            cy.visit('/pos');
            cy.wait('@loadPosCatalog');

            cy.get(searchInputSelector).clear().type(prod.code, { delay: 0 });
            cy.contains('button', prod.code).click();

            // 1. Terbitkan tagihan lalu batalkan -> keranjang tetap utuh
            cy.contains('button', 'Bayar Nontunai').click();
            cy.wait('@qrisCheckout').its('response.statusCode').should('eq', 201);
            cy.contains('h2', 'Pembayaran Non-Tunai (Xendit)').should('be.visible');
            cy.contains('button', 'Batalkan Tagihan (×)').click();
            cy.wait('@cancelQris').its('response.statusCode').should('eq', 200);
            cy.contains('1 jenis (1 unit)').should('be.visible');

            // 2. Terbitkan ulang lalu lunasi via webhook -> modal otomatis menampilkan Struk Lunas
            cy.contains('button', 'Bayar Nontunai').click();
            cy.wait('@qrisCheckout').then(({ response }) => {
              const invoiceCode = response.body.data.invoice_code;
              cy.intercept('GET', `**/api/transactions/${invoiceCode}/status`).as(
                'pollStatus'
              );
              cy.intercept('GET', '**/api/products*').as('reloadAfterSettle');

              cy.apiRequest({
                method: 'POST',
                url: '/payment/xendit-webhook',
                headers: { 'x-callback-token': webhookToken },
                body: {
                  id: `xnd-fe-uc04-${Date.now()}`,
                  external_id: invoiceCode,
                  status: 'PAID',
                  amount: 500000,
                  payment_method: 'QRIS',
                },
              })
                .its('status')
                .should('eq', 200);

              cy.wait('@pollStatus', { timeout: 10000 });
              cy.wait('@reloadAfterSettle', { timeout: 10000 });

              cy.contains('Pembayaran Lunas').should('be.visible');
              cy.get('#pos-receipt-printable').should('contain.text', invoiceCode);
              cy.contains('button', 'Transaksi Baru').click();
              cy.contains('button', prod.code).should('contain.text', 'Stok: 9');
            });
          });
        });
      }
    );
  });

  it('[TC-FE-12] Penolakan pembayaran tunai kurang dan kuantitas keranjang melebihi stok tersedia (negatif)', () => {
    cy.apiLogin('admin').then((token) => {
      cy.createTestProduct(token, {
        purchase_price: 400000,
        selling_price: 500000,
        current_stock: 5,
      }).then((prod) => {
        cy.intercept('GET', '**/api/products*').as('loadPosCatalog');
        cy.visit('/pos');
        cy.wait('@loadPosCatalog');

        // Keranjang kosong -> tombol bayar disabled
        cy.contains('button', 'Bayar Tunai').should('be.disabled');
        cy.contains('button', 'Bayar Nontunai').should('be.disabled');

        // Kuantitas melebihi stok (99 > 5) tertahan di batas stok 5
        cy.get(searchInputSelector).clear().type(prod.code, { delay: 0 });
        cy.contains('button', prod.code).click();
        cy.get('input[type="number"][max="5"]')
          .type('{selectall}99')
          .should('have.value', '5');
        cy.contains(
          `Kuantitas ${prod.name} melebihi stok fisik (5 unit).`
        ).should('be.visible');

        // Pembayaran tunai kurang dari total tagihan -> tombol submit disabled
        cy.contains('button', 'Bayar Tunai').click();
        cy.contains('h2', 'Pembayaran Tunai')
          .closest('form')
          .within(() => {
            cy.contains('label', 'Nominal Uang Diterima (Rp)')
              .parent()
              .find('input')
              .clear()
              .type('100000');
            cy.contains('Kekurangan Bayar').should('be.visible');
            cy.contains(
              'button[type="submit"]',
              'Proses Pembayaran & Cetak Nota'
            ).should('be.disabled');
            cy.contains('button', 'Batal').click();
          });

        cy.deleteTestProduct(token, prod.id);
      });
    });
  });
});
