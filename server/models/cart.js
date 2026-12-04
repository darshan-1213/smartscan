const { getDb } = require('./db');

async function initCartTable() {
  const db = await getDb();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS cart (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      product_id INTEGER,
      barcode TEXT,
      name TEXT,
      price REAL,
      weight_grams INTEGER,
      quantity INTEGER DEFAULT 1,
      added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
}

async function addToCart(product, userId) {
  const db = await getDb();
  const existing = await db.get(
    'SELECT * FROM cart WHERE user_id = ? AND barcode = ?',
    [userId, product.barcode]
  );
  if (existing) {
    await db.run(
      'UPDATE cart SET quantity = quantity + 1 WHERE user_id = ? AND barcode = ?',
      [userId, product.barcode]
    );
  } else {
    await db.run(
      `INSERT INTO cart (user_id, product_id, barcode, name, price, weight_grams, quantity)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, product.id, product.barcode, product.name, product.price, product.weight_grams, 1]
    );
  }
}

async function getCart(userId) {
  const db = await getDb();
  return db.all('SELECT * FROM cart WHERE user_id = ? ORDER BY added_at DESC', [userId]);
}

async function removeFromCart(id, userId) {
  const db = await getDb();
  await db.run('DELETE FROM cart WHERE id = ? AND user_id = ?', [id, userId]);
}

async function updateQuantity(id, quantity, userId) {
  const db = await getDb();
  if (quantity <= 0) {
    await db.run('DELETE FROM cart WHERE id = ? AND user_id = ?', [id, userId]);
  } else {
    await db.run('UPDATE cart SET quantity = ? WHERE id = ? AND user_id = ?', [quantity, id, userId]);
  }
}

async function clearCart(userId) {
  const db = await getDb();
  await db.run('DELETE FROM cart WHERE user_id = ?', [userId]);
}

async function getCartSummary(userId) {
  const db = await getDb();
  const items = await db.all('SELECT * FROM cart WHERE user_id = ?', [userId]);
  let totalPrice = 0;
  let totalWeight = 0;
  for (const item of items) {
    totalPrice += item.price * item.quantity;
    totalWeight += item.weight_grams * item.quantity;
  }
  return { items, totalPrice, totalWeight };
}

module.exports = {
  initCartTable,
  addToCart,
  getCart,
  removeFromCart,
  updateQuantity,
  clearCart,
  getCartSummary
};