/* global Cypress, cy, expect */

const resolveCredentials = (users, roleOrEmail = 'admin', password) => {
  if (typeof roleOrEmail === 'string' && users?.[roleOrEmail]) {
    return users[roleOrEmail];
  }
  if (typeof roleOrEmail === 'object' && roleOrEmail?.email) {
    return roleOrEmail;
  }
  return {
    email: roleOrEmail,
    password: password ?? 'password123',
  };
};

/**
 * Custom command login browser ter-cache menggunakan cy.session().
 * Menerima nama role ('admin' | 'owner') atau pasangan (email, password).
 */
Cypress.Commands.add('loginUI', (roleOrEmail = 'admin', password) => {
  return cy.env(['apiUrl', 'users'], { log: false }).then(({ apiUrl, users }) => {
    const resolvedApiUrl = apiUrl || 'http://localhost:5000/api';
    const creds = resolveCredentials(users, roleOrEmail, password);

    cy.session(
      ['ui-session', creds.email],
      () => {
        cy.visit('/login');
        cy.get('#email').clear().type(creds.email);
        cy.get('#password').clear().type(creds.password, { log: false });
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
              url: `${resolvedApiUrl}/auth/me`,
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
  });
});

// Alias agar kompatibel dengan pemanggilan cy.login()
Cypress.Commands.add('login', (roleOrEmail = 'admin', password) => {
  return cy.loginUI(roleOrEmail, password);
});

/**
 * Helper login langsung ke REST API Backend yang mengembalikan token JWT.
 * Menerima nama role ('admin' | 'owner') atau pasangan (email, password).
 */
Cypress.Commands.add('apiLogin', (roleOrEmail = 'admin', password) => {
  return cy.env(['apiUrl', 'users'], { log: false }).then(({ apiUrl, users }) => {
    const resolvedApiUrl = apiUrl || 'http://localhost:5000/api';
    const creds = resolveCredentials(users, roleOrEmail, password);

    return cy
      .request({
        method: 'POST',
        url: `${resolvedApiUrl}/auth/login`,
        body: { email: creds.email, password: creds.password },
      })
      .then((response) => {
        expect(response.status).to.eq(200);
        expect(response.body.success).to.eq(true);
        expect(response.body.data.token).to.be.a('string').and.not.be.empty;
        return response.body.data.token;
      });
  });
});

/**
 * Helper pemanggilan REST API dengan base URL otomatis dari env.apiUrl.
 */
Cypress.Commands.add('apiRequest', ({ token, url, headers = {}, ...rest }) => {
  return cy.env(['apiUrl'], { log: false }).then(({ apiUrl }) => {
    const resolvedApiUrl = apiUrl || 'http://localhost:5000/api';
    const fullUrl = url.startsWith('http') ? url : `${resolvedApiUrl}${url}`;
    const mergedHeaders = { ...headers };
    if (token) {
      mergedHeaders.Authorization = `Bearer ${token}`;
    }
    return cy.request({
      url: fullUrl,
      headers: mergedHeaders,
      ...rest,
    });
  });
});

/**
 * Helper membuat produk uji unik via API agar setiap test independen.
 */
Cypress.Commands.add('createTestProduct', (token, overrides = {}) => {
  const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const body = {
    code: `CY-PRD-${uniqueSuffix}`,
    name: `Produk Uji Cypress ${uniqueSuffix}`,
    category: 'ban',
    item_condition: 'baru',
    ring_size: 'R15',
    specification: '195/65 R15',
    purchase_price: 450000,
    selling_price: 600000,
    current_stock: 10,
    ...overrides,
  };

  return cy
    .apiRequest({
      method: 'POST',
      url: '/products',
      token,
      body,
    })
    .then((res) => {
      expect(res.status).to.eq(201);
      return res.body.data;
    });
});

/**
 * Helper best-effort menghapus produk uji (mengabaikan error bila sudah berelasi).
 */
Cypress.Commands.add('deleteTestProduct', (token, productId) => {
  if (!productId) return;
  return cy.apiRequest({
    method: 'DELETE',
    url: `/products/${productId}`,
    token,
    failOnStatusCode: false,
  });
});
