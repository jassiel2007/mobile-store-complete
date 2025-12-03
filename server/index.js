import express from 'express';
import cors from 'cors';
import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import Stripe from 'stripe';

dotenv.config();
const STRIPE_SECRET = process.env.STRIPE_SECRET || '';
const stripe = new Stripe(STRIPE_SECRET, { apiVersion: '2022-11-15' });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database(path.join(__dirname, 'store.db'));
const app = express();
app.use(cors());
app.use(express.json());

// initialize tables
db.prepare(`CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE,
  password TEXT,
  is_admin INTEGER DEFAULT 0
);`).run();

db.prepare(`CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT,
  brand TEXT,
  price REAL,
  rating REAL,
  stock INTEGER,
  img TEXT,
  specs TEXT,
  featured INTEGER DEFAULT 0
);`).run();

db.prepare(`CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  email TEXT,
  address TEXT,
  total REAL,
  stripe_session_id TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);`).run();

db.prepare(`CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER,
  product_id TEXT,
  name TEXT,
  price REAL,
  qty INTEGER,
  FOREIGN KEY(order_id) REFERENCES orders(id)
);`).run();

// Helpers
function rowToProduct(r) {
  if (!r) return null;
  return {
    id: r.id,
    name: r.name,
    brand: r.brand,
    price: r.price,
    rating: r.rating,
    stock: r.stock,
    img: r.img,
    specs: JSON.parse(r.specs || '[]'),
    featured: !!r.featured
  }
}

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-jwt';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@example.com';
const ADMIN_PWD = process.env.ADMIN_PWD || 'admin-secret'; // only for initial seed convenience

// Auth routes
app.post('/api/auth/register', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'email and password required' });
  const hashed = await bcrypt.hash(password, 10);
  try {
    const info = db.prepare('INSERT INTO users (email,password,is_admin) VALUES (?,?,?)').run(email, hashed, 0);
    const user = { id: info.lastInsertRowid, email, is_admin: 0 };
    const token = jwt.sign(user, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user });
  } catch (e) {
    res.status(400).json({ error: 'user exists or invalid' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'email and password required' });
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!row) return res.status(400).json({ error: 'invalid credentials' });
  const ok = await bcrypt.compare(password, row.password);
  if (!ok) return res.status(400).json({ error: 'invalid credentials' });
  const user = { id: row.id, email: row.email, is_admin: !!row.is_admin };
  const token = jwt.sign(user, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user });
});

function verifyToken(req, res, next) {
  const auth = req.headers['authorization'];
  if (!auth) return res.status(401).json({ error: 'no token' });
  const parts = auth.split(' ');
  if (parts.length !== 2) return res.status(401).json({ error: 'invalid token' });
  const token = parts[1];
  try {
    const data = jwt.verify(token, JWT_SECRET);
    req.user = data;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'invalid token' });
  }
}

// Public API
app.get('/api/products', (req, res) => {
  const rows = db.prepare('SELECT * FROM products').all();
  res.json(rows.map(rowToProduct));
});

app.get('/api/products/:id', (req, res) => {
  const r = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  res.json(rowToProduct(r));
});

// Create order (checkout via Stripe)
app.post('/api/checkout/create-session', async (req, res) => {
  const { cart, customer } = req.body; // cart: [{id,qty}], customer: {name,email,address}
  if (!Array.isArray(cart) || cart.length === 0) return res.status(400).json({ error: 'cart empty' });

  // fetch product details from DB, validate stock
  const items = [];
  for (const it of cart) {
    const p = db.prepare('SELECT * FROM products WHERE id = ?').get(it.id);
    if (!p) return res.status(400).json({ error: 'product not found', id: it.id });
    if (p.stock < it.qty) return res.status(400).json({ error: 'insufficient stock', id: it.id });
    items.push({ db: p, qty: it.qty });
  }

  // create Stripe line_items
  const line_items = items.map(i => ({
    price_data: {
      currency: 'usd',
      product_data: { name: i.db.name },
      unit_amount: Math.round(i.db.price * 100),
    },
    quantity: i.qty
  }));

  try {
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items,
      mode: 'payment',
      customer_email: customer?.email,
      success_url: (process.env.CLIENT_URL || 'http://localhost:5173') + '/success?session_id={CHECKOUT_SESSION_ID}',
      cancel_url: (process.env.CLIENT_URL || 'http://localhost:5173') + '/cart',
    });

    // store order with stripe_session_id but not finalize until webhook (for simplicity we will finalize after successful checkout via success endpoint in client)
    const insert = db.prepare('INSERT INTO orders (name,email,address,total,stripe_session_id) VALUES (?,?,?,?,?)');
    const total = items.reduce((s,i)=> s + i.db.price * i.qty, 0);
    const info = insert.run(customer?.name || '', customer?.email || '', JSON.stringify(customer?.address || ''), total, session.id);

    // store order items
    const insertItem = db.prepare('INSERT INTO order_items (order_id,product_id,name,price,qty) VALUES (?,?,?,?,?)');
    for (const it of items) {
      insertItem.run(info.lastInsertRowid, it.db.id, it.db.name, it.db.price, it.qty);
    }

    res.json({ url: session.url, sessionId: session.id });
  } catch (e) {
    console.error('stripe error', e);
    res.status(500).json({ error: 'stripe error', message: e.message });
  }
});

// Confirm order after successful payment (client calls this with session_id)
app.post('/api/checkout/confirm', async (req, res) => {
  const { sessionId } = req.body;
  if (!sessionId) return res.status(400).json({ error: 'sessionId required' });
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (!session || session.payment_status !== 'paid') {
      return res.status(400).json({ error: 'payment not confirmed' });
    }
    // find order and reduce stock
    const order = db.prepare('SELECT * FROM orders WHERE stripe_session_id = ?').get(sessionId);
    if (!order) return res.status(404).json({ error: 'order not found' });
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
    const update = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
    for (const it of items) {
      update.run(it.qty, it.product_id);
    }
    res.json({ ok: true, orderId: order.id });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ORDERS creation without stripe (legacy/simple)
app.post('/api/orders', (req, res) => {
  const { name, email, address, cart, total } = req.body;
  if (!name || !email || !address || !Array.isArray(cart)) return res.status(400).json({ error: 'Datos incompletos' });
  const insert = db.prepare('INSERT INTO orders (name,email,address,total) VALUES (?,?,?,?)');
  const info = insert.run(name, email, JSON.stringify(address), total);
  const orderId = info.lastInsertRowid;
  const insertItem = db.prepare('INSERT INTO order_items (order_id,product_id,name,price,qty) VALUES (?,?,?,?,?)');
  const updateStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
  const getProduct = db.prepare('SELECT * FROM products WHERE id = ?');
  const failed = [];
  for (const item of cart) {
    const p = getProduct.get(item.id);
    if (!p || p.stock < item.qty) {
      failed.push({ id: item.id, available: p ? p.stock : 0 });
      continue;
    }
    insertItem.run(orderId, item.id, item.name, item.price, item.qty);
    updateStock.run(item.qty, item.id);
  }
  if (failed.length) return res.status(400).json({ error: 'Algunos productos no disponibles', failed });
  res.json({ ok: true, orderId });
});

// ADMIN endpoints (protected)
app.post('/api/admin/products', verifyToken, (req, res) => {
  if (!req.user?.is_admin) return res.status(403).json({ error: 'forbidden' });
  const { id, name, brand, price, rating, stock, img, specs, featured } = req.body;
  if (!id || !name) return res.status(400).json({ error: 'id and name required' });
  try {
    db.prepare('INSERT INTO products (id,name,brand,price,rating,stock,img,specs,featured) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(id, name, brand||'', price||0, rating||0, stock||0, img||'', JSON.stringify(specs||[]), featured?1:0);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/admin/products/:id', verifyToken, (req, res) => {
  if (!req.user?.is_admin) return res.status(403).json({ error: 'forbidden' });
  const id = req.params.id;
  const { name, brand, price, rating, stock, img, specs, featured } = req.body;
  try {
    db.prepare('UPDATE products SET name=?,brand=?,price=?,rating=?,stock=?,img=?,specs=?,featured=? WHERE id=?')
      .run(name, brand||'', price||0, rating||0, stock||0, img||'', JSON.stringify(specs||[]), featured?1:0, id);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/admin/products/:id', verifyToken, (req, res) => {
  if (!req.user?.is_admin) return res.status(403).json({ error: 'forbidden' });
  const id = req.params.id;
  try {
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/admin/orders', verifyToken, (req, res) => {
  if (!req.user?.is_admin) return res.status(403).json({ error: 'forbidden' });
  const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  const getItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  const result = orders.map(o => ({ ...o, items: getItems.all(o.id) }));
  res.json(result);
});

// Seed default admin user if none
const adminRow = db.prepare('SELECT * FROM users WHERE email = ?').get(ADMIN_EMAIL);
if (!adminRow) {
  const hashed = bcrypt.hashSync(ADMIN_PWD, 10);
  db.prepare('INSERT INTO users (email,password,is_admin) VALUES (?,?,?)').run(ADMIN_EMAIL, hashed, 1);
  console.log('Created default admin:', ADMIN_EMAIL);
}

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log('Server running on port', PORT));
