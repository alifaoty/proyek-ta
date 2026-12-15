/* global cy, describe, it, expect */

describe('Backend API — UC-02: Pengelolaan Data Master Barang', () => {
  it('[TC-BE-04] CRUD Master Produk lengkap (POST, GET, PUT, DELETE) dengan stok terkunci saat PUT (positif)', () => {
    cy.apiLogin('admin').then((token) => {
      const code = `BE-PRD-${Date.now()}`;

      cy.apiRequest({
        method: 'POST',
        url: '/products',
        token,
        body: {
          code,
          name: 'Ban Uji API',
          category: 'ban',
          item_condition: 'baru',
          ring_size: 'R16',
          specification: '205/55 R16',
          purchase_price: 500000,
          selling_price: 650000,
          current_stock: 10,
        },
      }).then((createRes) => {
        expect(createRes.status).to.eq(201);
        expect(createRes.body.success).to.eq(true);
        const productId = createRes.body.data.id;

        cy.apiRequest({
          method: 'GET',
          url: `/products?search=${code}&category=ban&condition=baru`,
          token,
        }).then((listRes) => {
          expect(listRes.status).to.eq(200);
          expect(listRes.body.data).to.have.length(1);
        });

        cy.apiRequest({
          method: 'GET',
          url: `/products/${productId}`,
          token,
        })
          .its('status')
          .should('eq', 200);

        // PUT memperbarui nama/harga dan mengabaikan manipulasi current_stock
        cy.apiRequest({
          method: 'PUT',
          url: `/products/${productId}`,
          token,
          body: {
            code,
            name: 'Ban Uji API Updated',
            category: 'ban',
            item_condition: 'baru',
            ring_size: 'R16',
            purchase_price: 500000,
            selling_price: 700000,
            current_stock: 9999,
          },
        }).then((putRes) => {
          expect(putRes.status).to.eq(200);
          expect(putRes.body.data.name).to.eq('Ban Uji API Updated');
          expect(putRes.body.data.current_stock).to.eq(10);
        });

        cy.apiRequest({
          method: 'DELETE',
          url: `/products/${productId}`,
          token,
        }).then((delRes) => {
          expect(delRes.status).to.eq(200);
          expect(delRes.body.success).to.eq(true);
        });
      });
    });
  });

  it('[TC-BE-05] Penolakan input produk tidak valid (400) dan duplikasi kode SKU (409) (negatif)', () => {
    cy.apiLogin('admin').then((token) => {
      // 400: harga jual < harga beli
      cy.apiRequest({
        method: 'POST',
        url: '/products',
        token,
        body: {
          code: `BE-LOW-${Date.now()}`,
          name: 'Produk Harga Salah',
          category: 'ban',
          item_condition: 'baru',
          ring_size: 'R15',
          purchase_price: 800000,
          selling_price: 700000,
          current_stock: 4,
        },
        failOnStatusCode: false,
      }).then((res) => {
        expect(res.status).to.eq(400);
        expect(res.body.success).to.eq(false);
      });

      // 409: kode SKU duplikat
      cy.createTestProduct(token).then((prod) => {
        cy.apiRequest({
          method: 'POST',
          url: '/products',
          token,
          body: {
            code: prod.code,
            name: 'Duplikat SKU',
            category: 'ban',
            item_condition: 'baru',
            ring_size: 'R15',
            purchase_price: 400000,
            selling_price: 500000,
            current_stock: 2,
          },
          failOnStatusCode: false,
        }).then((dupRes) => {
          expect(dupRes.status).to.eq(409);
          expect(dupRes.body.success).to.eq(false);
        });

        cy.deleteTestProduct(token, prod.id);
      });
    });
  });

  it('[TC-BE-06] Penolakan ID produk tidak ditemukan (404) dan hapus produk berelasi mutasi (400) (negatif)', () => {
    cy.apiLogin('admin').then((token) => {
      // 404 pada GET / PUT / DELETE
      ['GET', 'PUT', 'DELETE'].forEach((method) => {
        cy.apiRequest({
          method,
          url: '/products/99999999',
          token,
          body: method === 'PUT' ? { name: 'Tidak Ada' } : undefined,
          failOnStatusCode: false,
        })
          .its('status')
          .should('eq', 404);
      });

      // 400 Integrity Guard: produk sudah memiliki riwayat mutasi
      cy.createTestProduct(token, { current_stock: 5 }).then((prod) => {
        cy.apiRequest({
          method: 'POST',
          url: '/inventory/outbound',
          token,
          body: {
            product_id: prod.id,
            quantity: 1,
            reason: 'pemakaian_internal',
          },
        })
          .its('status')
          .should('eq', 201);

        cy.apiRequest({
          method: 'DELETE',
          url: `/products/${prod.id}`,
          token,
          failOnStatusCode: false,
        }).then((delRes) => {
          expect(delRes.status).to.eq(400);
          expect(delRes.body.success).to.eq(false);
        });
      });
    });
  });
});
