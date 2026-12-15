/* global cy, describe, it, expect */

const getLocalIsoDate = () => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

describe('Backend API — UC-06 & UC-07: Biaya Operasional, Laporan & Dashboard Owner', () => {
  const todayStr = getLocalIsoDate();

  it('[TC-BE-15] CRUD Biaya Operasional, Laporan (Finansial, Stok, Audit), Ekspor PDF/Excel, dan Dashboard Owner (positif)', () => {
    cy.apiLogin('owner').then((ownerToken) => {
      // 1. CRUD Expenses (UC-06)
      cy.apiRequest({
        method: 'POST',
        url: '/expenses',
        token: ownerToken,
        body: {
          category: 'perlengkapan_bengkel',
          amount: 150000,
          expense_date: todayStr,
          notes: `BE-EXP-${Date.now()}`,
        },
      }).then((createRes) => {
        expect(createRes.status).to.eq(201);
        const expId = createRes.body.data.id;

        cy.apiRequest({
          method: 'GET',
          url: `/expenses?category=perlengkapan_bengkel`,
          token: ownerToken,
        })
          .its('status')
          .should('eq', 200);

        cy.apiRequest({
          method: 'PUT',
          url: `/expenses/${expId}`,
          token: ownerToken,
          body: {
            category: 'perawatan_alat',
            amount: 200000,
            expense_date: todayStr,
            notes: 'Updated expense',
          },
        })
          .its('status')
          .should('eq', 200);

        cy.apiRequest({
          method: 'DELETE',
          url: `/expenses/${expId}`,
          token: ownerToken,
        })
          .its('status')
          .should('eq', 200);
      });

      // 2. Laporan Finansial, Mutasi Stok, Audit Trail & Dashboard (UC-07)
      [
        `/reports/financial?start_date=2026-01-01&end_date=${todayStr}`,
        `/reports/stock-mutations?start_date=2026-01-01&end_date=${todayStr}`,
        `/reports/audit-trails?start_date=2026-01-01&end_date=${todayStr}`,
        '/dashboard/owner-summary',
      ].forEach((url) => {
        cy.apiRequest({ method: 'GET', url, token: ownerToken }).then((res) => {
          expect(res.status, url).to.eq(200);
          expect(res.body.success).to.eq(true);
        });
      });

      // 3. Ekspor Excel & PDF
      cy.apiRequest({
        method: 'GET',
        url: `/reports/export?type=financial&format=xlsx&start_date=2026-01-01&end_date=${todayStr}`,
        token: ownerToken,
        encoding: 'binary',
      }).then((res) => {
        expect(res.status).to.eq(200);
        expect(res.headers['content-type']).to.include(
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
      });

      cy.apiRequest({
        method: 'GET',
        url: `/reports/export?type=financial&format=pdf&start_date=2026-01-01&end_date=${todayStr}`,
        token: ownerToken,
        encoding: 'binary',
      }).then((res) => {
        expect(res.status).to.eq(200);
        expect(res.headers['content-type']).to.include('application/pdf');
      });
    });
  });

  it('[TC-BE-16] Penolakan Biaya Operasional nominal 0 (400), ID tidak ditemukan (404), dan filter tanggal laporan tidak valid (400) (negatif)', () => {
    cy.apiLogin('owner').then((ownerToken) => {
      cy.apiRequest({
        method: 'POST',
        url: '/expenses',
        token: ownerToken,
        body: {
          category: 'perlengkapan_bengkel',
          amount: 0,
          expense_date: todayStr,
        },
        failOnStatusCode: false,
      })
        .its('status')
        .should('eq', 400);

      cy.apiRequest({
        method: 'DELETE',
        url: '/expenses/99999999',
        token: ownerToken,
        failOnStatusCode: false,
      })
        .its('status')
        .should('eq', 404);

      cy.apiRequest({
        method: 'GET',
        url: '/reports/financial?start_date=2026-12-31&end_date=2026-01-01',
        token: ownerToken,
        failOnStatusCode: false,
      })
        .its('status')
        .should('eq', 400);

      cy.apiRequest({
        method: 'GET',
        url: '/reports/export?type=invalid&format=csv',
        token: ownerToken,
        failOnStatusCode: false,
      })
        .its('status')
        .should('eq', 400);
    });
  });
});
