const { getDb } = require('./db');

async function initProductTable() {
  const db = await getDb();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      barcode TEXT UNIQUE,
      name TEXT,
      price REAL,
      weight_grams INTEGER
    )
  `);

  const sampleProducts = [
    { barcode: '8901234567890', name: 'Milk 1L', price: 60, weight_grams: 1050 },
    { barcode: '8901234567891', name: 'Bread', price: 40, weight_grams: 400 },
    { barcode: '8901234567892', name: 'Rice 1kg', price: 80, weight_grams: 1000 },
    { barcode: '8901234567893', name: 'Coke 500ml', price: 35, weight_grams: 550 },
    { barcode: '8901234567894', name: 'Chips', price: 20, weight_grams: 100 },
    { barcode: '8901234567895', name: 'Soap', price: 45, weight_grams: 150 },
    { barcode: '8901234567896', name: 'Toothpaste', price: 85, weight_grams: 100 },
    { barcode: '8901234567897', name: 'Eggs 6pcs', price: 48, weight_grams: 360 }
  ];

  for (const product of sampleProducts) {
    await db.run(
      'INSERT OR IGNORE INTO products (barcode, name, price, weight_grams) VALUES (?, ?, ?, ?)',
      [product.barcode, product.name, product.price, product.weight_grams]
    );
  }
}

function buildBarcodeCandidates(barcode) {
  const raw = String(barcode || '').trim();
  const digits = raw.replace(/\D/g, '');
  const candidates = [raw, digits];

  if (digits.length === 12) candidates.push(`0${digits}`);
  if (digits.length === 13 && digits.startsWith('0')) candidates.push(digits.slice(1));

  return [...new Set(candidates.filter(Boolean))];
}

async function getProductByBarcode(barcode) {
  const db = await getDb();
  const candidates = buildBarcodeCandidates(barcode);

  if (!candidates.length) return null;

  const placeholders = candidates.map(() => '?').join(', ');
  return db.get(`SELECT * FROM products WHERE barcode IN (${placeholders}) LIMIT 1`, candidates);
}

async function getAllProducts() {
  const db = await getDb();
  return db.all('SELECT * FROM products');
}

module.exports = { initProductTable, getProductByBarcode, getAllProducts };
