const router = require('express').Router();
const bcrypt = require('bcrypt');
const { pool } = require('../config/db');
const { HttpError, wrap, validate, z } = require('../utils/helpers');
const { authenticate, signToken } = require('../middleware/auth');

const reg = z.object({ name: z.string().min(2).max(100), email: z.string().email(), password: z.string().min(8).max(100),
  phone: z.string().max(30).optional(), address: z.string().max(255).optional() });
router.post('/register', validate(reg), wrap(async (req, res) => {
  const { name, email, password, phone, address } = req.body;
  const [[ex]] = await pool.query('SELECT id FROM users WHERE email=?', [email]);
  if (ex) throw new HttpError(409, 'Email already registered');
  const hash = await bcrypt.hash(password, 12);
  // Public registration can only ever create customers.
  const [r] = await pool.query('INSERT INTO users (name,email,password_hash,phone,address,role) VALUES (?,?,?,?,?,"customer")', [name, email, hash, phone || null, address || null]);
  const u = { id: r.insertId, name, email, role: 'customer' };
  res.status(201).json({ token: signToken(u), user: u });
}));
router.post('/login', validate(z.object({ email: z.string().email(), password: z.string().min(1) })), wrap(async (req, res) => {
  const [[u]] = await pool.query('SELECT * FROM users WHERE email=?', [req.body.email]);
  const ok = u && u.active && await bcrypt.compare(req.body.password, u.password_hash);
  if (!ok) throw new HttpError(401, 'Wrong email or password');
  res.json({ token: signToken(u), user: { id: u.id, name: u.name, email: u.email, role: u.role } });
}));
router.get('/me', authenticate, wrap(async (req, res) => {
  const [[u]] = await pool.query('SELECT id,name,email,phone,address,role FROM users WHERE id=?', [req.user.id]); res.json(u);
}));
router.put('/me', authenticate, validate(z.object({ name: z.string().min(2).max(100), phone: z.string().max(30).optional(), address: z.string().max(255).optional() })),
  wrap(async (req, res) => {
    await pool.query('UPDATE users SET name=?,phone=?,address=? WHERE id=?', [req.body.name, req.body.phone || null, req.body.address || null, req.user.id]);
    res.json({ ok: true });
  }));
module.exports = router;
