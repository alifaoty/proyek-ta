/* global cy, describe, it, expect */

describe('Backend API — UC-05: Stock Opname & Persetujuan Adjustment', () => {
  it('[TC-BE-13] Pengajuan Stock Opname Admin dan persetujuan (Approve) oleh Owner memperbarui stok (positif)', () => {
    cy.apiLogin('admin').then((adminToken) => {
      cy.apiLogin('owner').then((ownerToken) => {
        cy.createTestProduct(adminToken, { current_stock: 10 }).then((prod) => {
          cy.apiRequest({
            method: 'POST',
            url: '/stock-opnames',
            token: adminToken,
            body: {
              product_id: prod.id,
              physical_stock: 8,
              notes: 'Audit fisik UC-05',
            },
          }).then((createRes) => {
            expect(createRes.status).to.eq(201);
            expect(createRes.body.data.difference).to.eq(-2);
            expect(createRes.body.data.status).to.eq('pending');
            const opnameId = createRes.body.data.id;

            cy.apiRequest({
              method: 'GET',
              url: `/stock-opnames/${opnameId}`,
              token: adminToken,
            })
              .its('status')
              .should('eq', 200);

            cy.apiRequest({
              method: 'PATCH',
              url: `/stock-opnames/${opnameId}/approve`,
              token: ownerToken,
              body: { approval_notes: 'Disetujui Owner' },
            }).then((approveRes) => {
              expect(approveRes.status).to.eq(200);
              expect(approveRes.body.data.status).to.eq('approved');
              expect(approveRes.body.data.updated_stock).to.eq(8);
            });
          });
        });
      });
    });
  });

  it('[TC-BE-14] Penolakan input tidak valid (400), Anti-IDOR (403), duplikat pending (409), dan Reject oleh Owner (negatif)', () => {
    cy.apiLogin('admin').then((adminToken) => {
      cy.apiLogin('owner').then((ownerToken) => {
        cy.createTestProduct(ownerToken, { current_stock: 10 }).then((prod) => {
          // 400: stok fisik negatif
          cy.apiRequest({
            method: 'POST',
            url: '/stock-opnames',
            token: adminToken,
            body: { product_id: prod.id, physical_stock: -1 },
            failOnStatusCode: false,
          })
            .its('status')
            .should('eq', 400);

          // Owner buat opname -> Admin tidak boleh akses detail (403 IDOR) & tidak boleh ajukan duplikat (409)
          cy.apiRequest({
            method: 'POST',
            url: '/stock-opnames',
            token: ownerToken,
            body: { product_id: prod.id, physical_stock: 9 },
          }).then((ownerOpn) => {
            const opnId = ownerOpn.body.data.id;

            cy.apiRequest({
              method: 'GET',
              url: `/stock-opnames/${opnId}`,
              token: adminToken,
              failOnStatusCode: false,
            })
              .its('status')
              .should('eq', 403);

            cy.apiRequest({
              method: 'POST',
              url: '/stock-opnames',
              token: adminToken,
              body: { product_id: prod.id, physical_stock: 7 },
              failOnStatusCode: false,
            })
              .its('status')
              .should('eq', 409);

            // 400: reject tanpa alasan
            cy.apiRequest({
              method: 'PATCH',
              url: `/stock-opnames/${opnId}/reject`,
              token: ownerToken,
              body: { approval_notes: '' },
              failOnStatusCode: false,
            })
              .its('status')
              .should('eq', 400);

            // Reject valid -> status rejected & stok tetap 10
            cy.apiRequest({
              method: 'PATCH',
              url: `/stock-opnames/${opnId}/reject`,
              token: ownerToken,
              body: { approval_notes: 'Perlu hitung ulang' },
            })
              .its('body.data.status')
              .should('eq', 'rejected');

            cy.apiRequest({
              method: 'GET',
              url: `/products/${prod.id}`,
              token: ownerToken,
            })
              .its('body.data.current_stock')
              .should('eq', 10);
          });
        });
      });
    });
  });
});
