const { HttpError } = require('../utils/httpHelper');
const { isValidAmount } = require('../utils/validators');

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

/**
 * Menyimpan detail item transaksi ke tabel transaction_items (beserta HPP & harga jual DB)
 * tanpa memotong stok fisik dan tanpa mencatat mutasi keluar (digunakan saat status masih 'pending').
 */
const insertPendingPosItems = async (conn, { items, preparedItems, transactionId }) => {
  const resolvedItems =
    preparedItems || (await preparePosItems(conn, items)).preparedItems;

  for (const item of resolvedItems) {
    const { productId, qty, costPrice, unitPrice, itemSubtotal } = item;

    await conn.execute(
      `INSERT INTO transaction_items
        (transaction_id, product_id, quantity, cost_price, unit_price, subtotal)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [transactionId, productId, qty, costPrice, unitPrice, itemSubtotal]
    );
  }
};

/**
 * Melunasi transaksi pembayaran digital (non-tunai) secara atomik & idempoten di dalam transaksi DB:
 * 1. Mengunci baris transactions berdasarkan invoice_code (FOR UPDATE).
 * 2. Idempoten: bila payment_status sudah 'settlement', langsung mengembalikan data tanpa memotong stok ulang.
 * 3. Mengunci baris products secara berurutan (FOR UPDATE), memvalidasi stok fisik, dan memotong current_stock.
 * 4. Mencatat mutasi keluar ('penjualan') ke stock_mutation_logs.
 * 5. Mengubah payment_status menjadi 'settlement' serta mengisi paid_at (dan metadata referensi/callback bila ada).
 */
const settleDigitalTransaction = async (
  conn,
  {
    invoiceCode,
    paymentReferenceId = null,
    paymentMethod = null,
    callbackPayload = null,
    paidAmount = undefined,
    currency = undefined,
    requireAmountValidation = false,
    actorId = null,
    mutationNotePrefix = 'Penjualan Kasir POS (Non-Tunai)',
  }
) => {
  const [trxRows] = await conn.execute(
    `SELECT
       id,
       invoice_code,
       subtotal,
       discount,
       grand_total,
       payment_method,
       payment_status,
       payment_reference_id,
       paid_at,
       cashier_id
     FROM transactions
     WHERE invoice_code = ?
     LIMIT 1
     FOR UPDATE`,
    [invoiceCode]
  );

  if (trxRows.length === 0) {
    throw new HttpError(404, `Transaksi dengan kode invoice ${invoiceCode} tidak ditemukan.`);
  }

  const trx = trxRows[0];

  if (trx.payment_status === 'settlement') {
    return {
      id: trx.id,
      invoice_code: trx.invoice_code,
      subtotal: Number(trx.subtotal),
      discount: Number(trx.discount),
      grand_total: Number(trx.grand_total),
      payment_method: trx.payment_method,
      payment_status: 'settlement',
      payment_reference_id: trx.payment_reference_id,
      paid_at: trx.paid_at,
      cashier_id: trx.cashier_id,
      alreadySettled: true,
    };
  }

  if (trx.payment_status !== 'pending') {
    throw new HttpError(
      400,
      `Transaksi ${invoiceCode} berstatus '${trx.payment_status}' dan tidak dapat dilunasi.`
    );
  }

  if (requireAmountValidation) {
    if (
      currency !== undefined &&
      currency !== null &&
      String(currency).trim() !== '' &&
      String(currency).trim().toUpperCase() !== 'IDR'
    ) {
      throw new HttpError(
        400,
        `Mata uang pembayaran webhook tidak valid (${currency}); wajib IDR.`
      );
    }

    if (!isValidAmount(paidAmount)) {
      throw new HttpError(
        400,
        'Nominal pembayaran pada webhook tidak valid atau tidak disertakan.'
      );
    }

    if (Number(paidAmount) < Number(trx.grand_total)) {
      throw new HttpError(
        400,
        `Nominal pembayaran (${Number(paidAmount)}) lebih kecil dari total tagihan (${Number(trx.grand_total)}).`
      );
    }
  }

  const [itemRows] = await conn.execute(
    `SELECT id, product_id, quantity
     FROM transaction_items
     WHERE transaction_id = ?
     ORDER BY id ASC`,
    [trx.id]
  );

  if (itemRows.length === 0) {
    throw new HttpError(400, `Item transaksi untuk ${invoiceCode} tidak ditemukan.`);
  }

  const uniqueProductIds = [...new Set(itemRows.map((it) => Number(it.product_id)))].sort(
    (a, b) => a - b
  );

  const productMap = new Map();
  for (const productId of uniqueProductIds) {
    const [prodRows] = await conn.execute(
      'SELECT id, name, current_stock FROM products WHERE id = ? FOR UPDATE',
      [productId]
    );
    if (prodRows.length === 0) {
      throw new HttpError(404, `Produk dengan ID ${productId} tidak ditemukan.`);
    }
    productMap.set(productId, {
      name: prodRows[0].name,
      remainingStock: Number(prodRows[0].current_stock),
    });
  }

  const deductions = [];
  for (const item of itemRows) {
    const productId = Number(item.product_id);
    const qty = Number(item.quantity);
    const prodState = productMap.get(productId);

    if (qty > prodState.remainingStock) {
      throw new HttpError(
        400,
        `Stok produk ${prodState.name} tidak mencukupi untuk pelunasan (sisa: ${prodState.remainingStock} unit)`
      );
    }

    prodState.remainingStock -= qty;
    deductions.push({
      productId,
      qty,
      stockAfter: prodState.remainingStock,
    });
  }

  const resolvedUserId = Number(actorId || trx.cashier_id);

  for (const d of deductions) {
    await conn.execute(
      'UPDATE products SET current_stock = current_stock - ? WHERE id = ?',
      [d.qty, d.productId]
    );

    await conn.execute(
      `INSERT INTO stock_mutation_logs
        (product_id, mutation_type, reference_code, quantity_change, stock_after, notes, user_id)
       VALUES (?, 'penjualan', ?, ?, ?, ?, ?)`,
      [
        d.productId,
        trx.invoice_code,
        -Math.abs(d.qty),
        d.stockAfter,
        `${mutationNotePrefix}: ${trx.invoice_code}`.slice(0, 255),
        resolvedUserId,
      ]
    );
  }

  const validMethod =
    paymentMethod && ['qris', 'va'].includes(paymentMethod)
      ? paymentMethod
      : trx.payment_method;

  const serializedPayload =
    callbackPayload !== null && callbackPayload !== undefined
      ? typeof callbackPayload === 'string'
        ? callbackPayload
        : JSON.stringify(callbackPayload)
      : null;

  await conn.execute(
    `UPDATE transactions
     SET payment_status = 'settlement',
         payment_method = ?,
         payment_reference_id = COALESCE(?, payment_reference_id),
         payment_callback_payload = COALESCE(?, payment_callback_payload),
         paid_at = COALESCE(paid_at, NOW())
     WHERE id = ?`,
    [validMethod, paymentReferenceId, serializedPayload, trx.id]
  );

  const [updatedRows] = await conn.execute(
    'SELECT payment_method, payment_reference_id, paid_at FROM transactions WHERE id = ? LIMIT 1',
    [trx.id]
  );
  const updated = updatedRows[0] || {};

  return {
    id: trx.id,
    invoice_code: trx.invoice_code,
    subtotal: Number(trx.subtotal),
    discount: Number(trx.discount),
    grand_total: Number(trx.grand_total),
    payment_method: updated.payment_method || validMethod,
    payment_status: 'settlement',
    payment_reference_id: updated.payment_reference_id ?? trx.payment_reference_id,
    paid_at: updated.paid_at || new Date(),
    cashier_id: trx.cashier_id,
    alreadySettled: false,
  };
};

module.exports = {
  preparePosItems,
  processPosItemsAndStock,
  insertPendingPosItems,
  settleDigitalTransaction,
};
