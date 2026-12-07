const { HttpError } = require('../utils/httpHelper');

/**
 * Mengunci baris produk secara berurutan (FOR UPDATE), memvalidasi stok fisik,
 * dan menghitung harga jual satuan serta subtotal murni dari database (products.selling_price).
 */
const preparePosItems = async (conn, items) => {
  const uniqueProductIds = [...new Set(items.map((it) => Number(it.product_id)))].sort(
    (a, b) => a - b
  );

  const productMap = new Map();
  for (const productId of uniqueProductIds) {
    const [prodRows] = await conn.execute(
      'SELECT id, name, purchase_price, selling_price, current_stock FROM products WHERE id = ? FOR UPDATE',
      [productId]
    );
    if (prodRows.length === 0) {
      throw new HttpError(404, `Produk dengan ID ${productId} tidak ditemukan.`);
    }
    const product = prodRows[0];
    productMap.set(productId, {
      name: product.name,
      costPrice: Number(product.purchase_price),
      sellingPrice: Number(product.selling_price),
      remainingStock: Number(product.current_stock),
    });
  }

  let subtotal = 0;
  const preparedItems = [];

  for (const item of items) {
    const productId = Number(item.product_id);
    const qty = Number(item.quantity);
    const prodState = productMap.get(productId);

    if (qty > prodState.remainingStock) {
      throw new HttpError(
        400,
        `Stok produk ${prodState.name} tidak mencukupi (sisa: ${prodState.remainingStock} unit)`
      );
    }

    prodState.remainingStock -= qty;
    const unitPrice = prodState.sellingPrice;
    const costPrice = prodState.costPrice;
    const itemSubtotal = qty * unitPrice;
    const stockAfter = prodState.remainingStock;

    subtotal += itemSubtotal;
    preparedItems.push({
      productId,
      qty,
      costPrice,
      unitPrice,
      itemSubtotal,
      stockAfter,
    });
  }

  return { subtotal, preparedItems };
};

/**
 * Memproses daftar item keranjang belanja POS secara atomik di dalam transaksi DB yang sedang berjalan:
 * 1. Mengunci baris produk (SELECT ... FOR UPDATE) & mengambil selling_price dari DB bila belum disiapkan.
 * 2. Memvalidasi ketersediaan stok fisik (melempar HttpError 400 jika stok kurang).
 * 3. Menyimpan detail item beserta cost_price (HPP historis) & unit_price (selling_price DB) ke transaction_items.
 * 4. Mengurangi current_stock pada tabel products.
 * 5. Mencatat mutasi keluar ke stock_mutation_logs (mutation_type = 'penjualan').
 */
const processPosItemsAndStock = async (
  conn,
  {
    items,
    preparedItems,
    transactionId,
    invoiceCode,
    cashierId,
    mutationNotePrefix = 'Penjualan Kasir POS',
  }
) => {
  const resolvedItems =
    preparedItems || (await preparePosItems(conn, items)).preparedItems;

  for (const item of resolvedItems) {
    const { productId, qty, costPrice, unitPrice, itemSubtotal, stockAfter } = item;

    await conn.execute(
      `INSERT INTO transaction_items
        (transaction_id, product_id, quantity, cost_price, unit_price, subtotal)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [transactionId, productId, qty, costPrice, unitPrice, itemSubtotal]
    );

    await conn.execute(
      'UPDATE products SET current_stock = current_stock - ? WHERE id = ?',
      [qty, productId]
    );

    await conn.execute(
      `INSERT INTO stock_mutation_logs
        (product_id, mutation_type, reference_code, quantity_change, stock_after, notes, user_id)
       VALUES (?, 'penjualan', ?, ?, ?, ?, ?)`,
      [
        productId,
        invoiceCode,
        -Math.abs(qty),
        stockAfter,
        `${mutationNotePrefix}: ${invoiceCode}`,
        cashierId,
      ]
    );
  }
};

module.exports = {
  preparePosItems,
  processPosItemsAndStock,
};
