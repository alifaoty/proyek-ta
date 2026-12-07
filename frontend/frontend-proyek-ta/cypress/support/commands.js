/* global Cypress, cy, expect */

const API_BASE_URL = 'http://localhost:5000/api';

/**
 * Custom command login browser ter-cache menggunakan cy.session().
 * Akun uji:
 * - Admin : admin@tokobanvelg.com / password123
 * - Owner : owner@tokobanvelg.com / password123
 */
Cypress.Commands.add(
  'login',
  (email = 'admin@tokobanvelg.com', password = 'password123') => {
    cy.session(
      [email, password],
      () => {
        cy.visit('/login');
        cy.get('#email').clear().type(email);
        cy.get('#password').clear().type(password, { log: false });
        cy.contains('button[type="submit"]', 'Masuk ke Akun').click();

        cy.location('pathname').should('not.eq', '/login');
        cy.window()
          .its('localStorage.token')
          .should('be.a', 'string')
          .and('not.be.empty');
      },
      {
        validate() {
          cy.getAllLocalStorage().then((storage) => {
            const baseUrl = Cypress.config('baseUrl');
            const originStorage = storage[baseUrl] || {};
            expect(originStorage.token).to.be.a('string').and.not.be.empty;

            cy.request({
              method: 'GET',
              url: `${API_BASE_URL}/auth/me`,
              headers: {
                Authorization: `Bearer ${originStorage.token}`,
              },
            })
              .its('status')
              .should('eq', 200);
          });
        },
      }
    );
  }
);

/**
 * Helper login langsung ke REST API Backend yang mengembalikan token JWT
 * untuk skenario pengujian API / RBAC negatif.
 */
Cypress.Commands.add(
  'apiLogin',
  (email = 'admin@tokobanvelg.com', password = 'password123') => {
    return cy
      .request({
        method: 'POST',
        url: `${API_BASE_URL}/auth/login`,
        body: { email, password },
      })
      .then((response) => {
        expect(response.status).to.eq(200);
        expect(response.body.success).to.eq(true);
        expect(response.body.data.token).to.be.a('string').and.not.be.empty;
        return response.body.data.token;
      });
  }
);
