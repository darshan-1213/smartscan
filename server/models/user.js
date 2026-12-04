const { getDb } = require('./db');
const crypto = require('crypto');

function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}

async function initUserTable() {
  const db = await getDb();

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE,
      email TEXT UNIQUE,
      password TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const columns = await db.all('PRAGMA table_info(users)');
  const columnNames = new Set(columns.map((column) => column.name));

  if (!columnNames.has('phone')) {
    await db.exec('ALTER TABLE users ADD COLUMN phone TEXT');
  }

  await db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone
    ON users(phone)
    WHERE phone IS NOT NULL AND phone != ''
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS otp_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contact TEXT NOT NULL,
      type TEXT NOT NULL,
      purpose TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

async function createUser(username, email, password, phone = null) {
  const db = await getDb();
  const hashed = hashPassword(password);

  await db.run(
    'INSERT INTO users (username, email, phone, password) VALUES (?, ?, ?, ?)',
    [username.trim(), email.trim().toLowerCase(), phone || null, hashed]
  );
}

async function findUserByUsername(username) {
  const db = await getDb();
  const login = String(username || '').trim();

  return db.get(
    'SELECT * FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)',
    [login, login]
  );
}

async function findUserByContact(contact, type) {
  const db = await getDb();
  if (type === 'phone') {
    return db.get('SELECT * FROM users WHERE phone = ?', [contact]);
  }
  return db.get('SELECT * FROM users WHERE lower(email) = lower(?)', [contact]);
}

async function updatePasswordByContact(contact, type, newPassword) {
  const db = await getDb();
  const hashed = hashPassword(newPassword);

  if (type === 'phone') {
    await db.run('UPDATE users SET password = ? WHERE phone = ?', [hashed, contact]);
    return;
  }

  await db.run('UPDATE users SET password = ? WHERE lower(email) = lower(?)', [hashed, contact]);
}

async function findUserById(id) {
  const db = await getDb();
  return db.get('SELECT id, username, email, phone, created_at FROM users WHERE id = ?', [id]);
}

module.exports = {
  initUserTable,
  createUser,
  findUserByUsername,
  findUserByContact,
  updatePasswordByContact,
  findUserById,
  hashPassword
};
