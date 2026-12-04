const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const { initDatabase } = require('./models/db');
const { initUserTable } = require('./models/user');
const authRoutes = require('./routes/auth');
const scanRoutes = require('./routes/scan');
const cartRoutes = require('./routes/cart');
const paymentRoutes = require('./routes/payment');
const verifyRoutes = require('./routes/verify');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors({
  origin: 'http://localhost:3000',
  credentials: true
}));
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Session middleware
app.use(session({
  secret: 'your-secret-key-change-this',
  store: new SQLiteStore({ db: 'sessions.db', dir: './database' }),
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 } // 1 week
}));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/scan', scanRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/verify', verifyRoutes);


// Products API
const { getAllProducts } = require('./models/product');
app.get('/api/products', async (req, res) => {
  try {
    const products = await getAllProducts();
    // Add emoji images
    const emojis = ['🥛', '🍞', '🍚', '🥤', '🍟', '🧼', '🪥', '🥚'];
    const result = products.map((p, i) => ({ ...p, image: emojis[i] || '📦' }));
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Serve frontend
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});
app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/dashboard.html'));
});

app.get('/home', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});
app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/login.html'));
});

// Initialize database and start server
async function start() {
  await initDatabase();
  await initUserTable();
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

start();