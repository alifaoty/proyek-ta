/* global cy, describe, it, expect */

const API_BASE_URL = 'http://localhost:5000/api';

const ADMIN = {
  email: 'admin@tokobanvelg.com',
  password: 'password123',
};

const OWNER = {
  email: 'owner@tokobanvelg.com',
  password: 'password123',
};

const OPERATIONAL_MENUS = [
  { label: 'Master Produk', path: '/master-products' },
  { label: 'Penjualan (POS)', path: '/pos' },
  { label: 'Penerimaan Barang', path: '/inventory/inbound' },
  { label: 'Mutasi Persediaan', path: '/inventory/outbound' },
  { label: 'Stok Opname', path: '/inventory/stock-opname' },
];

const OWNER_MENUS = [
  { label: 'Dashboard', path: '/dashboard' },
  { label: 'Persetujuan Stok Opname', path: '/owner/stock-approvals' },
  { label: 'Biaya Operasional', path: '/expenses' },
  { label: 'Laporan & Audit', path: '/reports' },
];

describe('Modul 1: Autentikasi & Proteksi RBAC (Admin vs Owner)', () => {
  it('AUTH-01: Login valid sebagai Admin Kasir mengarahkan ke /pos dan hanya menampilkan menu Operasional', () => {
    cy.clearAllLocalStorage();
    cy.intercept('POST', '**/api/auth/login').as('loginAdmin');

    cy.visit('/login');
    cy.contains('h1', 'Toko Ban & Velg').should('be.visible');

    cy.get('#email').type(ADMIN.email);
    cy.get('#password').type(ADMIN.password, { log: false });
    cy.contains('button[type="submit"]', 'Masuk ke Akun').click();

    cy.wait('@loginAdmin').its('response.statusCode').should('eq', 200);
    cy.location('pathname').should('eq', '/pos');
    cy.window()
      .its('localStorage.token')
      .should('be.a', 'string')
      .and('not.be.empty');

    // Verifikasi Sidebar hanya merender grup menu Operasional tanpa grup Khusus Owner
    cy.get('aside').within(() => {
      cy.contains('Operasional').should('be.visible');
      OPERATIONAL_MENUS.forEach(({ label, path }) => {
        cy.contains('a', label)
          .should('be.visible')
          .and('have.attr', 'href', path);
      });

      cy.contains('Khusus Owner').should('not.exist');
      OWNER_MENUS.forEach(({ path }) => {
        cy.get(`a[href="${path}"]`).should('not.exist');
      });

      cy.get('[aria-label="Sesi aktif"]').should('contain.text', 'admin');
    });
  });

  it('AUTH-02: Login valid sebagai Owner mengarahkan ke /dashboard dan menampilkan menu Khusus Owner', () => {
    cy.clearAllLocalStorage();
    cy.intercept('POST', '**/api/auth/login').as('loginOwner');

    cy.visit('/login');
    cy.get('#email').type(OWNER.email);
    cy.get('#password').type(OWNER.password, { log: false });
    cy.contains('button[type="submit"]', 'Masuk ke Akun').click();

    cy.wait('@loginOwner').its('response.statusCode').should('eq', 200);
    cy.location('pathname').should('eq', '/dashboard');
    cy.window()
      .its('localStorage.token')
      .should('be.a', 'string')
      .and('not.be.empty');

    // Verifikasi Sidebar menampilkan grup Operasional sekaligus grup Khusus Owner
    cy.get('aside').within(() => {
      cy.contains('Operasional').should('be.visible');
      cy.contains('Khusus Owner').should('be.visible');

      OWNER_MENUS.forEach(({ label, path }) => {
        cy.contains('a', label)
          .should('be.visible')
          .and('have.attr', 'href', path);
      });

      cy.get('[aria-label="Sesi aktif"]').should('contain.text', 'owner');
    });
  });

  it('AUTH-03: Login gagal dengan password salah tetap berada di /login dan menampilkan pesan error merah', () => {
    cy.clearAllLocalStorage();
    cy.intercept('POST', '**/api/auth/login').as('failedLogin');

    cy.visit('/login');
    cy.get('#email').type(ADMIN.email);
    cy.get('#password').type('passwordSalah123', { log: false });
    cy.contains('button[type="submit"]', 'Masuk ke Akun').click();

    cy.wait('@failedLogin').its('response.statusCode').should('eq', 401);
    cy.location('pathname').should('eq', '/login');

    cy.get('[role="alert"]')
      .should('be.visible')
      .and('have.class', 'text-rose-700')
      .and('contain.text', 'Email atau kata sandi salah. Silakan coba lagi.');

    cy.window().then((win) => {
      expect(win.localStorage.getItem('token')).to.equal(null);
      expect(win.localStorage.getItem('user')).to.equal(null);
    });
  });

  it('AUTH-04: Akses rute terproteksi (/pos, /master-products, /dashboard) tanpa token dialihkan ke /login', () => {
    cy.clearAllLocalStorage();

    ['/pos', '/master-products', '/dashboard'].forEach((protectedRoute) => {
      cy.visit(protectedRoute);
      cy.location('pathname').should('eq', '/login');
      cy.contains('button[type="submit"]', 'Masuk ke Akun').should('be.visible');
    });
  });

  it('AUTH-05: Admin mengakses URL eksklusif Owner (/dashboard, /owner/stock-approvals, /expenses, /reports) dialihkan ke /unauthorized', () => {
    cy.login(ADMIN.email, ADMIN.password);

    ['/dashboard', '/owner/stock-approvals', '/expenses', '/reports'].forEach(
      (ownerRoute) => {
        cy.visit(ownerRoute);
        cy.location('pathname').should('eq', '/unauthorized');

        cy.contains('HTTP 403 • Forbidden').should('be.visible');
        cy.contains('h1', 'Akses Ditolak').should('be.visible');
        cy.contains(
          'Maaf, peran akun Anda tidak memiliki wewenang untuk mengakses modul atau halaman ini.'
        ).should('be.visible');
        cy.contains('a', 'Kembali ke Halaman Utama').should(
          'have.attr',
          'href',
          '/pos'
        );
      }
    );
  });

  it('AUTH-06: Tembak langsung endpoint API eksklusif Owner menggunakan token Admin seluruhnya ditolak 403 Forbidden', () => {
    const ownerOnlyEndpoints = [
      { method: 'GET', path: '/dashboard/owner-summary' },
      { method: 'GET', path: '/expenses' },
      { method: 'POST', path: '/expenses' },
      { method: 'GET', path: '/reports/financial' },
      { method: 'GET', path: '/reports/stock-mutations' },
      { method: 'GET', path: '/reports/audit-trails' },
      { method: 'GET', path: '/inventory/mutations' },
      { method: 'PATCH', path: '/stock-opnames/1/approve' },
      { method: 'PATCH', path: '/stock-opnames/1/reject' },
    ];

    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      ownerOnlyEndpoints.forEach(({ method, path }) => {
        cy.request({
          method,
          url: `${API_BASE_URL}${path}`,
          headers: {
            Authorization: `Bearer ${adminToken}`,
          },
          failOnStatusCode: false,
        }).then((response) => {
          expect(response.status, `${method} ${path}`).to.eq(403);
          expect(response.body.success).to.eq(false);
          expect(response.body.message).to.eq(
            'Akses terlarang untuk peran Anda'
          );
        });
      });
    });
  });

  it('AUTH-07: Reload halaman mempertahankan sesi melalui GET /api/auth/me dan klik Logout mengembalikan ke /login', () => {
    cy.login(ADMIN.email, ADMIN.password);
    cy.intercept('GET', '**/api/auth/me').as('getMe');

    cy.visit('/pos');
    cy.wait('@getMe').its('response.statusCode').should('be.oneOf', [200, 304]);
    cy.location('pathname').should('eq', '/pos');
    cy.contains('h1', 'Penjualan (POS)').should('be.visible');

    // Reload halaman harus memverifikasi ulang sesi tanpa keluar dari halaman aktif
    cy.reload();
    cy.wait('@getMe').its('response.statusCode').should('be.oneOf', [200, 304]);
    cy.location('pathname').should('eq', '/pos');
    cy.contains('h1', 'Penjualan (POS)').should('be.visible');

    // Klik tombol Logout pada Sidebar
    cy.get('aside button[aria-label="Keluar dari Sistem"]').click();
    cy.location('pathname').should('eq', '/login');

    cy.window().then((win) => {
      expect(win.localStorage.getItem('token')).to.equal(null);
      expect(win.localStorage.getItem('user')).to.equal(null);
    });

    // Pastikan akses ulang ke rute privat kembali ditolak ke /login
    cy.visit('/pos');
    cy.location('pathname').should('eq', '/login');
  });
});
