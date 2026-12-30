const db = require('./database');

/**
 * Memastikan skema ENUM operational_expenses.category dan stock_mutation_logs.mutation_type
 * selaras sebelum server mulai menerima request.
 */
const EXPENSE_CATEGORY_ENUM =
  "ENUM('listrik_air_internet', 'perlengkapan_bengkel', 'konsumsi_toko', 'perawatan_alat', 'lain_lain')";
const MUTATION_TYPE_ENUM =
  "ENUM('masuk', 'penjualan', 'keluar_non_penjualan', 'penyesuaian')";

async function initializeSchemas() {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS operational_expenses (
        id INT AUTO_INCREMENT PRIMARY KEY,
        expense_code VARCHAR(50) NOT NULL UNIQUE,
        category ${EXPENSE_CATEGORY_ENUM} NOT NULL,
        amount DECIMAL(12, 2) NOT NULL,
        expense_date DATE NOT NULL,
        notes TEXT NULL,
        created_by INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_expense_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE RESTRICT
      ) ENGINE=InnoDB;
    `);

    const [expCols] = await db.query("SHOW COLUMNS FROM operational_expenses LIKE 'category'");
    if (expCols.length > 0) {
      const expType = String(expCols[0].Type || expCols[0].type || '').toLowerCase();
      if (
        expType.startsWith('enum(') &&
        expType !== "enum('listrik_air_internet','perlengkapan_bengkel','konsumsi_toko','perawatan_alat','lain_lain')"
      ) {
        await db.query(
          `ALTER TABLE operational_expenses MODIFY COLUMN category ${EXPENSE_CATEGORY_ENUM} NOT NULL`
        );
      }
    }
  } catch (err) {
    console.warn('Info pemeriksaan tabel operational_expenses:', err.message);
  }

  try {
    const [cols] = await db.query("SHOW COLUMNS FROM stock_mutation_logs LIKE 'mutation_type'");
    if (cols.length > 0) {
      const colType = String(cols[0].Type || cols[0].type || '').toLowerCase();
      const targetType = "enum('masuk','penjualan','keluar_non_penjualan','penyesuaian')";

      if (colType.startsWith('enum(') && colType !== targetType) {
        if (colType.includes("'adjustment_opname'")) {
          if (!colType.includes("'penyesuaian'")) {
            await db.query(
              "ALTER TABLE stock_mutation_logs MODIFY COLUMN mutation_type ENUM('masuk', 'keluar', 'penjualan', 'keluar_non_penjualan', 'adjustment_opname', 'penyesuaian') NOT NULL"
            );
          }
          await db.query(
            "UPDATE stock_mutation_logs SET mutation_type = 'penyesuaian' WHERE mutation_type = 'adjustment_opname'"
          );
        }
        await db.query(
          `ALTER TABLE stock_mutation_logs MODIFY COLUMN mutation_type ${MUTATION_TYPE_ENUM} NOT NULL`
        );
      }
    }
  } catch (err) {
    console.warn('Info pemeriksaan skema stock_mutation_logs:', err.message);
  }

  try {
    const [userCols] = await db.query("SHOW COLUMNS FROM users LIKE 'is_active'");
    if (userCols.length === 0) {
      await db.query(
        'ALTER TABLE users ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER role'
      );
    }
  } catch (err) {
    console.warn('Info pemeriksaan skema users.is_active:', err.message);
  }
}

module.exports = { initializeSchemas };
