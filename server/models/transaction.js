const { getDb } = require('./db');

async function initTransactionTable() {
  const db = await getDb();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id TEXT UNIQUE,
      total_amount REAL,
      total_weight INTEGER,
      status TEXT,
      payment_intent_id TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

async function saveTransaction(transactionId, totalAmount, totalWeight, status, paymentIntentId = null) {
  const db = await getDb();
  await db.run(
    'INSERT INTO transactions (transaction_id, total_amount, total_weight, status, payment_intent_id) VALUES (?, ?, ?, ?, ?)',
    [transactionId, totalAmount, totalWeight, status, paymentIntentId]
  );
  return { saved: true };
}

async function getTransaction(transactionId) {
  const db = await getDb();
  return db.get('SELECT * FROM transactions WHERE transaction_id = ?', [transactionId]);
}

module.exports = { initTransactionTable, saveTransaction, getTransaction };