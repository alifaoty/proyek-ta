/* global cy, describe, it, expect */

describe('Backend API — UC-04: Transaksi POS & Payment Gateway', () => {
  it('[TC-BE-10] Transaksi POS Tunai valid dengan diskon, proteksi harga server, dan riwayat transaksi (positif)', () => {
    cy.apiLogin('admin').then((token) => {
      cy.createTestProduct(token, {
        purchase_price: 400000,
        selling_price: 500000,
        current_stock: 10,
      }).then((prod) => {
        cy.apiRequest({
          method: 'POST',
          url: '/transactions',
          token,
          body: {
            payment_method: 'cash',
            discount: 50000,
            paid_amount: 500000,
            // Anti-Price Tampering: unit_price: 1 wajib diabaikan oleh server
            items: [{ product_id: prod.id, quantity: 1, unit_price: 1 }],
          },
        }).then((res) => {
          expect(res.status).to.eq(201);
          expect(res.body.data.grand_total).to.eq(450000);
          expect(res.body.data.change_amount).to.eq(50000);
          expect(res.body.data.payment_status).to.eq('settlement');

          cy.apiRequest({
            method: 'GET',
            url: `/transactions/${res.body.data.id}`,
            token,
          }).then((detailRes) => {
            expect(detailRes.status).to.eq(200);
            expect(detailRes.body.data.items[0].unit_price).to.eq(500000);
          });

          cy.apiRequest({
            method: 'GET',
            url: '/transactions?payment_status=settlement&payment_method=cash&limit=5',
            token,
          })
            .its('status')
            .should('eq', 200);
        });
      });
    });
  });

  it('[TC-BE-11] Transaksi Non-Tunai (QRIS), cek status, pelunasan Webhook idempoten, dan pembatalan tagihan (positif)', () => {
    cy.env(['XENDIT_WEBHOOK_TOKEN'], { log: false }).then(
      ({ XENDIT_WEBHOOK_TOKEN: webhookToken }) => {
        cy.apiLogin('admin').then((token) => {
          cy.createTestProduct(token, {
            purchase_price: 400000,
            selling_price: 500000,
            current_stock: 10,
          }).then((prod) => {
            // 1. Buat tagihan -> cek status -> lunasi via webhook (2x idempoten)
            cy.apiRequest({
              method: 'POST',
              url: '/transactions/charge-qris',
              token,
              body: {
                payment_method: 'qris',
                discount: 0,
                items: [{ product_id: prod.id, quantity: 1 }],
              },
            }).then((chargeRes) => {
              expect(chargeRes.status).to.eq(201);
              const invoiceCode = chargeRes.body.data.invoice_code;

              cy.apiRequest({
                method: 'GET',
                url: `/transactions/${invoiceCode}/status`,
                token,
              })
                .its('body.data.payment_status')
                .should('eq', 'pending');

              const whPayload = {
                id: `xnd-uc04-${Date.now()}`,
                external_id: invoiceCode,
                status: 'PAID',
                amount: 500000,
                payment_method: 'QRIS',
              };

              cy.apiRequest({
                method: 'POST',
                url: '/payment/xendit-webhook',
                headers: { 'x-callback-token': webhookToken },
                body: whPayload,
              })
                .its('body.data.payment_status')
                .should('eq', 'settlement');

              // Idempotensi webhook kedua -> stok hanya terpotong 1 kali (10 -> 9)
              cy.apiRequest({
                method: 'POST',
                url: '/payment/xendit-webhook',
                headers: { 'x-callback-token': webhookToken },
                body: whPayload,
              })
                .its('status')
                .should('eq', 200);

              cy.apiRequest({
                method: 'GET',
                url: `/products/${prod.id}`,
                token,
              })
                .its('body.data.current_stock')
                .should('eq', 9);
            });

            // 2. Buat tagihan baru lalu batalkan (cancel)
            cy.apiRequest({
              method: 'POST',
              url: '/transactions/charge-qris',
              token,
              body: {
                payment_method: 'qris',
                discount: 0,
                items: [{ product_id: prod.id, quantity: 1 }],
              },
            }).then((charge2) => {
              cy.apiRequest({
                method: 'POST',
                url: `/transactions/${charge2.body.data.invoice_code}/cancel`,
                token,
              }).then((cancelRes) => {
                expect(cancelRes.status).to.eq(200);
                expect(cancelRes.body.data.payment_status).to.eq('cancel');
              });
            });
          });
        });
      }
    );
  });

  it('[TC-BE-12] Penolakan transaksi tidak valid/overstock (400), invoice tidak ada (404), dan webhook token salah (401) (negatif)', () => {
    cy.apiLogin('admin').then((token) => {
      cy.createTestProduct(token, {
        purchase_price: 400000,
        selling_price: 500000,
        current_stock: 5,
      }).then((prod) => {
        // 400: uang kurang, diskon > subtotal, & stok kurang
        [
          {
            payment_method: 'cash',
            discount: 0,
            paid_amount: 100000,
            items: [{ product_id: prod.id, quantity: 1 }],
          },
          {
            payment_method: 'cash',
            discount: 9999999,
            paid_amount: 500000,
            items: [{ product_id: prod.id, quantity: 1 }],
          },
          {
            payment_method: 'cash',
            discount: 0,
            paid_amount: 50000000,
            items: [{ product_id: prod.id, quantity: 99 }],
          },
        ].forEach((body) => {
          cy.apiRequest({
            method: 'POST',
            url: '/transactions',
            token,
            body,
            failOnStatusCode: false,
          })
            .its('status')
            .should('eq', 400);
        });

        // 404: transaksi / invoice tidak ditemukan
        cy.apiRequest({
          method: 'GET',
          url: '/transactions/99999999',
          token,
          failOnStatusCode: false,
        })
          .its('status')
          .should('eq', 404);

        cy.apiRequest({
          method: 'GET',
          url: '/transactions/INV-TIDAK-ADA/status',
          token,
          failOnStatusCode: false,
        })
          .its('status')
          .should('eq', 404);

        // 401: x-callback-token webhook salah
        cy.apiRequest({
          method: 'POST',
          url: '/payment/xendit-webhook',
          headers: { 'x-callback-token': 'token_palsu' },
          body: { external_id: 'INV-TEST', status: 'PAID' },
          failOnStatusCode: false,
        })
          .its('status')
          .should('eq', 401);

        cy.deleteTestProduct(token, prod.id);
      });
    });
  });
});
