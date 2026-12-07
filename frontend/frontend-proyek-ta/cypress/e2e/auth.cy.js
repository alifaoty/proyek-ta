describe('Autentikasi & Hak Akses RBAC', () => {
  it('Berhasil login sebagai Admin Kasir dan memblokir akses rute Owner', () => {
    cy.visit('/login');

    cy.get('input[type="email"]').type('admin@tokobanvelg.com');
    cy.get('input[type="password"]').type('password123');
    cy.get('button[type="submit"]').click();

    cy.url().should('not.include', '/login');

    // Verifikasi Admin ditolak saat mengakses halaman khusus Owner
    cy.visit('/reports');
    cy.url().should('include', '/unauthorized');
  });
});