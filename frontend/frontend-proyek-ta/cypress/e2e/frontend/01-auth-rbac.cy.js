/* global cy, describe, it, expect */

describe('Frontend E2E — UC-01: Autentikasi Pengguna & Proteksi RBAC', () => {
  it('[TC-FE-01] Login valid Admin ke /pos dan Owner ke /dashboard beserta menu Sidebar sesuai peran (positif)', () => {
    cy.env(['users'], { log: false }).then(({ users }) => {
      // 1. Login sebagai Admin
      cy.clearAllLocalStorage();
      cy.intercept('POST', '**/api/auth/login').as('loginAdmin');
      cy.visit('/login');
      cy.get('#email').type(users.admin.email);
      cy.get('#password').type(users.admin.password, { log: false });
      cy.contains('button[type="submit"]', 'Masuk ke Akun').click();

      cy.wait('@loginAdmin').its('response.statusCode').should('eq', 200);
      cy.location('pathname').should('eq', '/pos');
      cy.get('aside').within(() => {
        cy.contains('Operasional').should('be.visible');
        cy.contains('Khusus Owner').should('not.exist');
      });

      // 2. Login sebagai Owner
      cy.clearAllLocalStorage();
      cy.intercept('POST', '**/api/auth/login').as('loginOwner');
      cy.visit('/login');
      cy.get('#email').type(users.owner.email);
      cy.get('#password').type(users.owner.password, { log: false });
      cy.contains('button[type="submit"]', 'Masuk ke Akun').click();

      cy.wait('@loginOwner').its('response.statusCode').should('eq', 200);
      cy.location('pathname').should('eq', '/dashboard');
      cy.get('aside').within(() => {
        cy.contains('Operasional').should('be.visible');
        cy.contains('Khusus Owner').should('be.visible');
      });
    });
  });

  it('[TC-FE-02] Login gagal dengan password salah menampilkan pesan error di /login (negatif)', () => {
    cy.env(['users'], { log: false }).then(({ users }) => {
      cy.clearAllLocalStorage();
      cy.intercept('POST', '**/api/auth/login').as('failedLogin');

      cy.visit('/login');
      cy.get('#email').type(users.admin.email);
      cy.get('#password').type('passwordSalah123', { log: false });
      cy.contains('button[type="submit"]', 'Masuk ke Akun').click();

      cy.wait('@failedLogin').its('response.statusCode').should('eq', 401);
      cy.location('pathname').should('eq', '/login');
      cy.get('[role="alert"]')
        .should('be.visible')
        .and('contain.text', 'Email atau kata sandi salah. Silakan coba lagi.');
    });
  });

  it('[TC-FE-03] Proteksi rute tanpa token ke /login, Admin akses halaman Owner ke /unauthorized, dan Logout (negatif & positif)', () => {
    // 1. Tanpa login -> dialihkan ke /login
    cy.clearAllLocalStorage();
    cy.visit('/pos');
    cy.location('pathname').should('eq', '/login');

    // 2. Admin mengakses halaman khusus Owner -> dialihkan ke /unauthorized
    cy.loginUI('admin');
    cy.visit('/dashboard');
    cy.location('pathname').should('eq', '/unauthorized');
    cy.contains('h1', 'Akses Ditolak').should('be.visible');

    // 3. Kembali ke halaman utama lalu Logout
    cy.contains('a', 'Kembali ke Halaman Utama').click();
    cy.location('pathname').should('eq', '/pos');
    cy.get('aside button[aria-label="Keluar dari Sistem"]').click();
    cy.location('pathname').should('eq', '/login');
    cy.window().then((win) => {
      expect(win.localStorage.getItem('token')).to.equal(null);
    });
  });
});
