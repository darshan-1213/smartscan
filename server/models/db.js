const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const path = require('path');

let dbInstance = null;

async function getDb() {
  if (!dbInstance) {
    dbInstance = await open({
      filename: path.join(__dirname, '../../database/store.db'),
      driver: sqlite3.Database
    });
  }
  return dbInstance;
}

async function initDatabase() {
  const { initProductTable } = require('./product');
  const { initCartTable } = require('./cart');
  const { initTransactionTable } = require('./transaction');

  await initProductTable();
  await initCartTable();
  await initTransactionTable();

  console.log('Database initialized successfully');
}

module.exports = { getDb, initDatabase };
