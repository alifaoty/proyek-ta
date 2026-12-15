/* global cy, describe, it, expect */

describe('Backend API — UC-03: Transaksi Mutasi Barang (Masuk & Keluar)', () => {
  it('[TC-BE-07] Pencatatan barang masuk (Inbound), barang keluar (Outbound), dan riwayat mutasi Owner (positif)', () => {
    cy.apiLogin('admin').then((adminToken) => {
      cy.apiLogin('owner').then((ownerToken) => {
        cy.createTestProduct(adminToken, { current_stock: 10 }).then((prod) => {
          // Inbound +5 -> 15
          cy.apiRequest({
            method: 'POST',
            url: '/inventory/inbound',
            token: adminToken,
            body: {
              supplier_name: 'PT Supplier API Uji',
              received_date: '2026-12-07',
              items: [
                { product_id: prod.id, quantity: 5, purchase_price: 475000 },
              ],
            },
          }).then((inbRes) => {
            expect(inbRes.status).to.eq(201);
            expect(inbRes.body.data.receipt_number).to.match(/^INB-/);
          });

          // Outbound -3 -> 12
          cy.apiRequest({
            method: 'POST',
            url: '/inventory/outbound',
            token: adminToken,
            body: {
              product_id: prod.id,
              quantity: 3,
              reason: 'retur_rusak',
              notes: 'Cacat pabrik',
            },
          }).then((outRes) => {
            expect(outRes.status).to.eq(201);
            expect(outRes.body.data.stock_after).to.eq(12);
          });

          // Owner mengambil kartu mutasi
          cy.apiRequest({
            method: 'GET',
            url: `/inventory/mutations?product_id=${prod.id}`,
            token: ownerToken,
          }).then((mutRes) => {
            expect(mutRes.status).to.eq(200);
            expect(mutRes.body.data).to.be.an('array').with.length(2);
          });
        });
      });
    });
  });

  it('[TC-BE-08] Penolakan Inbound dengan payload tidak valid (400) dan nomor surat jalan duplikat (409) (negatif)', () => {
    cy.apiLogin('admin').then((token) => {
      cy.createTestProduct(token, { current_stock: 5 }).then((prod) => {
        cy.apiRequest({
          method: 'POST',
          url: '/inventory/inbound',
          token,
          body: { supplier_name: '', received_date: '2026-12-07', items: [] },
          failOnStatusCode: false,
        })
          .its('status')
          .should('eq', 400);

        const dupReceipt = `INB-DUP-${Date.now()}`;
        const payload = {
          receipt_number: dupReceipt,
          supplier_name: 'PT Supplier',
          received_date: '2026-12-07',
          items: [{ product_id: prod.id, quantity: 1, purchase_price: 450000 }],
        };

        cy.apiRequest({
          method: 'POST',
          url: '/inventory/inbound',
          token,
          body: payload,
        })
          .its('status')
          .should('eq', 201);

        cy.apiRequest({
          method: 'POST',
          url: '/inventory/inbound',
          token,
          body: payload,
          failOnStatusCode: false,
        }).then((dupRes) => {
          expect(dupRes.status).to.eq(409);
          expect(dupRes.body.success).to.eq(false);
        });
      });
    });
  });

  it('[TC-BE-09] Penolakan Outbound melebihi sisa stok (400) dan produk tidak ditemukan (404) (negatif)', () => {
    cy.apiLogin('admin').then((token) => {
      cy.createTestProduct(token, { current_stock: 5 }).then((prod) => {
        cy.apiRequest({
          method: 'POST',
          url: '/inventory/outbound',
          token,
          body: {
            product_id: prod.id,
            quantity: 99,
            reason: 'retur_rusak',
          },
          failOnStatusCode: false,
        }).then((res) => {
          expect(res.status).to.eq(400);
          expect(res.body.success).to.eq(false);
        });

        cy.apiRequest({
          method: 'POST',
          url: '/inventory/outbound',
          token,
          body: {
            product_id: 99999999,
            quantity: 1,
            reason: 'hilang',
          },
          failOnStatusCode: false,
        })
          .its('status')
          .should('eq', 404);

        cy.deleteTestProduct(token, prod.id);
      });
    });
  });
});
