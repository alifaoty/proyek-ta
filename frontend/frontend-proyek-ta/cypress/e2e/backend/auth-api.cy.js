/* global cy, describe, it, expect */

describe('Backend API — UC-01: Autentikasi & Proteksi RBAC', () => {
  it('[TC-BE-01] Login valid Admin & Owner serta verifikasi profil sesi dan health check (positif)', () => {
    cy.apiRequest({ method: 'GET', url: '/health' }).then((healthRes) => {
      expect(healthRes.status).to.eq(200);
      expect(healthRes.body.success).to.eq(true);
      expect(healthRes.body.db_status).to.eq('Connected');
    });

    cy.env(['users'], { log: false }).then(({ users }) => {
      ['admin', 'owner'].forEach((role) => {
        cy.apiRequest({
          method: 'POST',
          url: '/auth/login',
          body: users[role],
        }).then((loginRes) => {
          expect(loginRes.status).to.eq(200);
          expect(loginRes.headers['content-type']).to.include(
            'application/json'
          );
          expect(loginRes.body.success).to.eq(true);
          expect(loginRes.body.data.token).to.be.a('string').and.not.be.empty;
          expect(loginRes.body.data.user.role).to.eq(role);

          cy.apiRequest({
            method: 'GET',
            url: '/auth/me',
            token: loginRes.body.data.token,
          }).then((meRes) => {
            expect(meRes.status).to.eq(200);
            expect(meRes.body.data.email).to.eq(users[role].email);
            expect(meRes.body.data.role).to.eq(role);
          });
        });
      });
    });
  });

  it('[TC-BE-02] Login menolak input kosong/tidak valid (400) dan kredensial salah (401) (negatif)', () => {
    cy.env(['users'], { log: false }).then(({ users }) => {
      cy.apiRequest({
        method: 'POST',
        url: '/auth/login',
        body: { email: 'format-salah', password: '123' },
        failOnStatusCode: false,
      }).then((res) => {
        expect(res.status).to.eq(400);
        expect(res.body.success).to.eq(false);
      });

      cy.apiRequest({
        method: 'POST',
        url: '/auth/login',
        body: { email: users.admin.email, password: 'passwordSalah999' },
        failOnStatusCode: false,
      }).then((res) => {
        expect(res.status).to.eq(401);
        expect(res.body.success).to.eq(false);
      });
    });
  });

  it('[TC-BE-03] Endpoint privat menolak akses tanpa token (401) dan endpoint Owner menolak role Admin (403) (negatif)', () => {
    // 401 tanpa token & token palsu
    ['/auth/me', '/products', '/transactions', '/expenses'].forEach((url) => {
      cy.apiRequest({
        method: 'GET',
        url,
        failOnStatusCode: false,
      })
        .its('status')
        .should('eq', 401);
    });

    cy.apiRequest({
      method: 'GET',
      url: '/auth/me',
      token: 'token.tidak.valid',
      failOnStatusCode: false,
    })
      .its('status')
      .should('eq', 401);

    // 403 Admin mengakses endpoint khusus Owner
    const ownerEndpoints = [
      { method: 'GET', url: '/dashboard/owner-summary' },
      { method: 'GET', url: '/expenses' },
      { method: 'POST', url: '/expenses' },
      { method: 'GET', url: '/reports/financial' },
      { method: 'GET', url: '/reports/export?type=financial&format=pdf' },
      { method: 'GET', url: '/inventory/mutations' },
      { method: 'PATCH', url: '/stock-opnames/1/approve' },
      { method: 'PATCH', url: '/stock-opnames/1/reject' },
    ];

    cy.apiLogin('admin').then((adminToken) => {
      ownerEndpoints.forEach(({ method, url }) => {
        cy.apiRequest({
          method,
          url,
          token: adminToken,
          failOnStatusCode: false,
        }).then((res) => {
          expect(res.status, `${method} ${url}`).to.eq(403);
          expect(res.body.success).to.eq(false);
        });
      });
    });
  });
});
