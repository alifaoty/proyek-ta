/* global cy, describe, it, before, expect */

const API_BASE_URL = 'http://localhost:5000/api';

const ADMIN = {
  email: 'admin@tokobanvelg.com',
  password: 'password123',
};

const OWNER = {
  email: 'owner@tokobanvelg.com',
  password: 'password123',
};

describe('Modul 5: Stock Opname & Persetujuan (Pengajuan, Anti-IDOR, Approval/Rejection & Anti-Stale Overwrite)', () => {
  const ts = Date.now();
  const productA = {
    id: null,
    code: `CY-OPN-A-${ts}`,
    name: 'Ban Uji Opname A',
    purchasePrice: 450000,
    sellingPrice: 600000,
  };
  const productB = {
    id: null,
    code: `CY-OPN-B-${ts}`,
    name: 'Velg Uji Opname B',
    purchasePrice: 1000000,
    sellingPrice: 1300000,
  };

  const opnameA = { id: null, code: null };
  const ownerOpnameB = { id: null, code: null };

  const comboboxInputSelector =
    'input[placeholder="Cari nama barang, kode SKU, atau ukuran ring..."]';

  before(() => {
    // Setup 2 produk uji idempoten dengan stok awal masing-masing 10 unit
    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/products`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          code: productA.code,
          name: productA.name,
          category: 'ban',
          item_condition: 'baru',
          ring_size: 'R15',
          specification: '195/65 R15',
          purchase_price: productA.purchasePrice,
          selling_price: productA.sellingPrice,
          current_stock: 10,
        },
      }).then((resA) => {
        expect(resA.status).to.eq(201);
        productA.id = resA.body.data.id;
      });

      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/products`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          code: productB.code,
          name: productB.name,
          category: 'velg',
          item_condition: 'baru',
          ring_size: 'R17',
          specification: '17x7.5 PCD 5x114',
          purchase_price: productB.purchasePrice,
          selling_price: productB.sellingPrice,
          current_stock: 10,
        },
      }).then((resB) => {
        expect(resB.status).to.eq(201);
        productB.id = resB.body.data.id;
      });
    });
  });

  it('OPN-01: Admin mengajukan hitung fisik Stock Opname produk A (fisik 8, selisih -2) berstatus pending tanpa mengubah stok sistem', () => {
    cy.login(ADMIN.email, ADMIN.password);

    cy.intercept('GET', '**/api/products*').as('loadOpnameProducts');
    cy.intercept('GET', '**/api/stock-opnames*').as('loadOpnameHistory');
    cy.intercept('POST', '**/api/stock-opnames').as('submitOpname');

    cy.visit('/inventory/stock-opname');
    cy.wait(['@loadOpnameProducts', '@loadOpnameHistory']);
    cy.contains('h1', 'Stok Opname').should('be.visible');

    // Pilih produk A lewat ProductSearchCombobox
    cy.get(comboboxInputSelector).clear().type(productA.code, { delay: 0 });
    cy.contains('button', productA.code)
      .should('be.visible')
      .and('contain.text', '10 unit')
      .click();

    // Isi Stok Fisik Aktual = 8 (selisih -2 dari stok sistem 10)
    cy.contains('label', 'Stok Fisik Aktual di Rak')
      .parent()
      .find('input[type="number"]')
      .clear()
      .type('8');

    // Verifikasi kalkulasi badge selisih real-time
    cy.contains('-2 unit (Kurang/Hilang)').should('be.visible');

    cy.contains('label', 'Catatan / Keterangan Kondisi Barang')
      .parent()
      .find('textarea')
      .clear()
      .type('Pengecekan rak depan ditemukan selisih kurang 2 unit');

    cy.contains(
      'button[type="submit"]',
      'Kirim Pengajuan Stok Opname ke Owner'
    ).click();

    cy.wait('@submitOpname').then(({ response }) => {
      expect(response.statusCode).to.eq(201);
      expect(response.body.success).to.eq(true);
      expect(response.body.data.opname_code).to.match(/^OPN-/);
      expect(response.body.data.system_stock).to.eq(10);
      expect(response.body.data.physical_stock).to.eq(8);
      expect(response.body.data.difference).to.eq(-2);
      expect(response.body.data.status).to.eq('pending');

      opnameA.id = response.body.data.id;
      opnameA.code = response.body.data.opname_code;
    });

    cy.contains(
      'Hasil perhitungan fisik stok opname berhasil diajukan dan menunggu persetujuan Owner.'
    ).should('be.visible');

    // Pastikan tampil di tabel riwayat Admin dengan status Menunggu
    cy.contains('tbody tr', productA.code)
      .should('be.visible')
      .and('contain.text', '-2 unit (Kurang/Hilang)')
      .and('contain.text', 'Menunggu');

    // Pastikan current_stock master produk A masih tetap 10 sebelum disetujui Owner
    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      cy.request({
        method: 'GET',
        url: `${API_BASE_URL}/products/${productA.id}`,
        headers: { Authorization: `Bearer ${adminToken}` },
      }).then((prodRes) => {
        expect(prodRes.status).to.eq(200);
        expect(prodRes.body.data.current_stock).to.eq(10);
      });
    });
  });

  it('OPN-02: Menolak pengajuan Stock Opname ganda pada produk A yang masih berstatus pending (409 Conflict)', () => {
    cy.login(ADMIN.email, ADMIN.password);

    cy.intercept('GET', '**/api/products*').as('loadOpnameProducts');
    cy.intercept('GET', '**/api/stock-opnames*').as('loadOpnameHistory');
    cy.intercept('POST', '**/api/stock-opnames').as('submitDuplicateOpname');

    cy.visit('/inventory/stock-opname');
    cy.wait(['@loadOpnameProducts', '@loadOpnameHistory']);

    cy.get(comboboxInputSelector).clear().type(productA.code, { delay: 0 });
    cy.contains('button', productA.code).click();

    cy.contains('label', 'Stok Fisik Aktual di Rak')
      .parent()
      .find('input[type="number"]')
      .clear()
      .type('7');

    cy.contains(
      'button[type="submit"]',
      'Kirim Pengajuan Stok Opname ke Owner'
    ).click();

    cy.wait('@submitDuplicateOpname').then(({ response }) => {
      expect(response.statusCode).to.eq(409);
      expect(response.body.success).to.eq(false);
      expect(response.body.message).to.eq(
        'Masih terdapat pengajuan stok opname berstatus pending untuk produk ini.'
      );
    });

    cy.contains(
      'Masih terdapat pengajuan stok opname berstatus pending untuk produk ini.'
    ).should('be.visible');
  });

  it('OPN-03: Keamanan Isolasi Riwayat & Anti-IDOR menolak Admin melihat atau mengakses detail opname milik Owner (403 Forbidden)', () => {
    // 1. Buat pengajuan opname untuk produk B menggunakan akun Owner via REST API
    cy.apiLogin(OWNER.email, OWNER.password)
      .then((ownerToken) => {
        return cy.request({
          method: 'POST',
          url: `${API_BASE_URL}/stock-opnames`,
          headers: { Authorization: `Bearer ${ownerToken}` },
          body: {
            product_id: productB.id,
            physical_stock: 9,
            notes: 'Pengajuan audit fisik internal oleh Owner',
          },
        });
      })
      .then((createRes) => {
        expect(createRes.status).to.eq(201);
        ownerOpnameB.id = createRes.body.data.id;
        ownerOpnameB.code = createRes.body.data.opname_code;

        // 2. Login sebagai Admin di UI -> riwayat opname Admin tidak boleh memuat dokumen milik Owner
        cy.login(ADMIN.email, ADMIN.password);
        cy.intercept('GET', '**/api/stock-opnames*').as('adminOpnamesReq');

        cy.visit('/inventory/stock-opname');
        cy.wait('@adminOpnamesReq').then(({ response }) => {
          expect(response.statusCode).to.be.oneOf([200, 304]);
          const ids = response.body.data.map((row) => row.id);
          expect(ids).to.not.include(ownerOpnameB.id);
        });

        cy.contains('tbody tr', ownerOpnameB.code).should('not.exist');

        // 3. Uji serangan IDOR langsung ke GET /api/stock-opnames/:id milik Owner menggunakan token Admin
        cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
          cy.request({
            method: 'GET',
            url: `${API_BASE_URL}/stock-opnames/${ownerOpnameB.id}`,
            headers: { Authorization: `Bearer ${adminToken}` },
            failOnStatusCode: false,
          }).then((idorRes) => {
            expect(idorRes.status).to.eq(403);
            expect(idorRes.body.success).to.eq(false);
            expect(idorRes.body.message).to.eq(
              'Anda tidak memiliki akses ke dokumen opname ini.'
            );
          });
        });
      });
  });

  it('OPN-04: Owner menyetujui pengajuan opname produk A di /owner/stock-approvals dan memperbarui stok produk A menjadi 8', () => {
    cy.login(OWNER.email, OWNER.password);

    cy.intercept('GET', '**/api/stock-opnames*').as('loadPendingOpnames');
    cy.intercept('PATCH', `**/api/stock-opnames/${opnameA.id}/approve`).as(
      'approveOpnameA'
    );

    cy.visit('/owner/stock-approvals');
    cy.wait('@loadPendingOpnames');
    cy.contains('h1', 'Persetujuan Stok Opname').should('be.visible');

    // Klik Setujui pada baris opname produk A
    cy.contains('tbody tr', opnameA.code)
      .should('be.visible')
      .and('contain.text', productA.code)
      .within(() => {
        cy.contains('button', 'Setujui').click();
      });

    cy.intercept('GET', '**/api/stock-opnames*').as('reloadPendingAfterApprove');

    cy.contains('h2', 'Konfirmasi Setujui Stok Opname')
      .should('be.visible')
      .closest('form')
      .within(() => {
        cy.contains(opnameA.code).should('be.visible');
        cy.get('textarea')
          .clear()
          .type('Selisih fisik telah diverifikasi gudang dan disetujui Owner');

        cy.contains(
          'button[type="submit"]',
          'Setujui & Sesuaikan Stok'
        ).click();
      });

    cy.wait('@approveOpnameA').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.body.success).to.eq(true);
      expect(response.body.data.status).to.eq('approved');
      expect(response.body.data.updated_stock).to.eq(8);
    });

    cy.wait('@reloadPendingAfterApprove');

    cy.contains(
      'Penyesuaian stok opname berhasil disetujui dan saldo inventori telah diperbarui.'
    ).should('be.visible');
    cy.contains('tbody tr', opnameA.code).should('not.exist');

    // Verifikasi stok produk A di halaman /master-products telah berubah menjadi 8 unit
    cy.intercept('GET', '**/api/products*').as('loadMasterProducts');
    cy.visit('/master-products');
    cy.wait('@loadMasterProducts');

    cy.get(comboboxInputSelector).clear().type(productA.code, { delay: 0 });
    cy.contains('tbody tr', productA.code)
      .should('be.visible')
      .and('contain.text', '8 unit');
  });

  it('OPN-05: Menolak penolakan (Reject) opname tanpa mengisi Alasan Penolakan di UI maupun via API (400 Bad Request)', () => {
    cy.login(OWNER.email, OWNER.password);

    cy.intercept('GET', '**/api/stock-opnames*').as('loadPendingOpnames');
    cy.visit('/owner/stock-approvals');
    cy.wait('@loadPendingOpnames');

    // 1. Buka modal Tolak pada dokumen pending produk B dan biarkan alasan kosong
    cy.contains('tbody tr', ownerOpnameB.code)
      .should('be.visible')
      .within(() => {
        cy.contains('button', 'Tolak').click();
      });

    cy.contains('h2', 'Konfirmasi Tolak Stok Opname')
      .should('be.visible')
      .closest('form')
      .within(() => {
        cy.get('textarea').clear();
        cy.contains('button[type="submit"]', 'Tolak Pengajuan').click();

        cy.contains(
          'Alasan penolakan wajib diisi sebelum menolak pengajuan.'
        ).should('be.visible');

        cy.contains('button', 'Batal').click();
      });

    // 2. Uji penolakan langsung via API tanpa approval_notes -> 400 Bad Request
    cy.apiLogin(OWNER.email, OWNER.password).then((ownerToken) => {
      cy.request({
        method: 'PATCH',
        url: `${API_BASE_URL}/stock-opnames/${ownerOpnameB.id}/reject`,
        headers: { Authorization: `Bearer ${ownerToken}` },
        body: { approval_notes: '   ' },
        failOnStatusCode: false,
      }).then((rejectErrRes) => {
        expect(rejectErrRes.status).to.eq(400);
        expect(rejectErrRes.body.success).to.eq(false);
        expect(rejectErrRes.body.message).to.eq(
          'Alasan penolakan (approval_notes) wajib diisi.'
        );
      });
    });
  });

  it('OPN-06: Owner menolak pengajuan opname produk B dengan alasan valid tanpa mengubah stok produk B (tetap 10)', () => {
    cy.login(OWNER.email, OWNER.password);

    cy.intercept('GET', '**/api/stock-opnames*').as('loadPendingOpnames');
    cy.intercept(
      'PATCH',
      `**/api/stock-opnames/${ownerOpnameB.id}/reject`
    ).as('rejectOpnameB');

    cy.visit('/owner/stock-approvals');
    cy.wait('@loadPendingOpnames');

    cy.contains('tbody tr', ownerOpnameB.code)
      .should('be.visible')
      .within(() => {
        cy.contains('button', 'Tolak').click();
      });

    cy.intercept('GET', '**/api/stock-opnames*').as('reloadPendingAfterReject');

    cy.contains('h2', 'Konfirmasi Tolak Stok Opname')
      .should('be.visible')
      .closest('form')
      .within(() => {
        cy.get('textarea')
          .clear()
          .type('Stok cadangan di rak belakang belum ikut dihitung');

        cy.contains('button[type="submit"]', 'Tolak Pengajuan').click();
      });

    cy.wait('@rejectOpnameB').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.body.success).to.eq(true);
      expect(response.body.data.status).to.eq('rejected');
    });

    cy.wait('@reloadPendingAfterReject');

    cy.contains(
      'Pengajuan penyesuaian stok opname telah ditolak oleh Owner.'
    ).should('be.visible');
    cy.contains('tbody tr', ownerOpnameB.code).should('not.exist');

    // Pastikan saldo current_stock produk B tetap utuh di 10 unit
    cy.apiLogin(OWNER.email, OWNER.password).then((ownerToken) => {
      cy.request({
        method: 'GET',
        url: `${API_BASE_URL}/products/${productB.id}`,
        headers: { Authorization: `Bearer ${ownerToken}` },
      }).then((prodRes) => {
        expect(prodRes.status).to.eq(200);
        expect(prodRes.body.data.current_stock).to.eq(10);
      });
    });
  });

  it('OPN-07: Keamanan Anti-Stale Stock Overwrite menolak approval (409 Conflict) apabila stok sistem berubah setelah opname diajukan', () => {
    cy.apiLogin(ADMIN.email, ADMIN.password).then((adminToken) => {
      // 1. Ajukan opname baru untuk produk B (stok sistem saat diajukan = 10, hitung fisik = 9)
      cy.request({
        method: 'POST',
        url: `${API_BASE_URL}/stock-opnames`,
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          product_id: productB.id,
          physical_stock: 9,
          notes: 'Pengajuan uji proteksi stale stock overwrite',
        },
      }).then((newOpnameRes) => {
        expect(newOpnameRes.status).to.eq(201);
        expect(newOpnameRes.body.data.system_stock).to.eq(10);
        const staleOpnameId = newOpnameRes.body.data.id;

        // 2. Lakukan transaksi penjualan POS 1 unit produk B sehingga current_stock berubah dari 10 menjadi 9
        cy.request({
          method: 'POST',
          url: `${API_BASE_URL}/transactions`,
          headers: { Authorization: `Bearer ${adminToken}` },
          body: {
            payment_method: 'cash',
            discount: 0,
            paid_amount: productB.sellingPrice,
            items: [
              {
                product_id: productB.id,
                quantity: 1,
                unit_price: productB.sellingPrice,
              },
            ],
          },
        }).then((trxRes) => {
          expect(trxRes.status).to.eq(201);

          // 3. Owner mencoba menyetujui pengajuan opname lama -> wajib ditolak 409 Conflict
          cy.apiLogin(OWNER.email, OWNER.password).then((ownerToken) => {
            cy.request({
              method: 'PATCH',
              url: `${API_BASE_URL}/stock-opnames/${staleOpnameId}/approve`,
              headers: { Authorization: `Bearer ${ownerToken}` },
              body: {
                approval_notes: 'Percobaan approve saat stok sudah basi',
              },
              failOnStatusCode: false,
            }).then((staleApproveRes) => {
              expect(staleApproveRes.status).to.eq(409);
              expect(staleApproveRes.body.success).to.eq(false);
              expect(staleApproveRes.body.message).to.eq(
                'Stok sistem telah berubah sejak opname diajukan. Silakan tolak pengajuan ini dan lakukan hitung ulang.'
              );

              // Tolak tiket basi agar antrean pending Owner tetap bersih
              cy.request({
                method: 'PATCH',
                url: `${API_BASE_URL}/stock-opnames/${staleOpnameId}/reject`,
                headers: { Authorization: `Bearer ${ownerToken}` },
                body: {
                  approval_notes:
                    'Ditolak karena stok berubah akibat transaksi penjualan POS',
                },
              })
                .its('status')
                .should('eq', 200);
            });
          });
        });
      });
    });
  });
});
