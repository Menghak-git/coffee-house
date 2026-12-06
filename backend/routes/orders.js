const router = require('express').Router();
const { pool, tx } = require('../config/db');
const { HttpError, wrap, validate, round, audit, z } = require('../utils/helpers');
const { authenticate, requireRole, staffUp } = require('../middleware/auth');

const { computeNeed, deductStock, split, checkProducts, deductProducts } = require('../utils/stock');

const place = z.object({
  order_type: z.enum(['pickup', 'delivery']), delivery_address: z.string().max(255).optional(),
  payment_method: z.enum(['Cash', 'QR Payment', 'Card']), promo_code: z.string().max(30).optional(), note: z.string().max(255).optional(),
  items: z.array(z.object({ product_id: z.number().int(), size_id: z.number().int().nullable().optional(), qty: z.number().int().min(1).max(50), options: z.string().max(255).optional() })).min(1),
}).refine(o => o.order_type === 'pickup' || (o.delivery_address && o.delivery_address.length > 4), { message: 'delivery_address required for delivery', path: ['delivery_address'] });

router.post('/', authenticate, requireRole('customer'), validate(place), wrap(async (req, res) => {
  const b = req.body;
  const out = await tx(async (c) => {
    const lines = []; let subtotal = 0;
    for (const it of b.items) {   // prices come from the DB, never from the client
      const [[p]] = await c.query('SELECT id,name,base_price FROM products WHERE id=? AND is_active=1', [it.product_id]);
      if (!p) throw new HttpError(400, `Product ${it.product_id} is not available`);
      let size = null;
      if (it.size_id) { [[size]] = await c.query('SELECT id,name,price_delta FROM product_sizes WHERE id=? AND product_id=?', [it.size_id, p.id]); if (!size) throw new HttpError(400, 'Invalid size'); }
      const unit = round(p.base_price + (size ? size.price_delta : 0), 2);
      subtotal += unit * it.qty; lines.push({ ...it, name: p.name, size_name: size && size.name, unit });
    }
    const { tracked, recipe } = await split(c, b.items);
    await checkProducts(c, tracked);   // counted products (croissant...) must have enough pieces
    const need = await computeNeed(c, recipe);   // recipe products: ingredient availability check (stock is deducted on completion)
    for (const [id, q] of Object.entries(need)) {
      const [[i]] = await c.query('SELECT name,stock_qty FROM ingredients WHERE id=?', [id]);
      if (i.stock_qty < q) throw new HttpError(409, 'Sorry, some items are currently unavailable (out of stock)');
    }
    let discount = 0;
    if (b.promo_code) {
      const [[pr]] = await c.query('SELECT discount_percent FROM promotions WHERE code=? AND active=1 AND (ends_on IS NULL OR ends_on>=CURDATE())', [b.promo_code]);
      if (!pr) throw new HttpError(400, 'Invalid promo code'); discount = round(subtotal * pr.discount_percent / 100, 2);
    }
    const fee = b.order_type === 'delivery' ? +process.env.DELIVERY_FEE || 0 : 0;
    const total = round(subtotal - discount + fee, 2);
    const [o] = await c.query('INSERT INTO orders (customer_id,order_type,delivery_address,payment_method,subtotal,discount,delivery_fee,total,note) VALUES (?,?,?,?,?,?,?,?,?)',
      [req.user.id, b.order_type, b.delivery_address || null, b.payment_method, round(subtotal, 2), discount, fee, total, b.note || null]);
    for (const l of lines) await c.query('INSERT INTO order_items (order_id,product_id,size_id,product_name,size_name,qty,unit_price,options) VALUES (?,?,?,?,?,?,?,?)', [o.insertId, l.product_id, l.size_id || null, l.name, l.size_name || null, l.qty, l.unit, l.options || null]);
    await c.query('INSERT INTO payments (order_id,method,amount) VALUES (?,?,?)', [o.insertId, b.payment_method, total]);
    return { id: o.insertId, total };
  });
  req.app.get('io').to('staff').emit('order:new', out);   // real-time notification for managers/staff
  res.status(201).json(out);
}));

const baseSql = `SELECT o.*, u.name customer_name, u.phone customer_phone FROM orders o JOIN users u ON u.id=o.customer_id`;
async function withItems(rows) {
  for (const o of rows) o.items = (await pool.query('SELECT product_id,product_name,size_name,qty,unit_price,options FROM order_items WHERE order_id=?', [o.id]))[0];
  return rows;
}
router.get('/mine', authenticate, wrap(async (req, res) => res.json(await withItems((await pool.query(`${baseSql} WHERE o.customer_id=? ORDER BY o.id DESC`, [req.user.id]))[0]))));
router.get('/', ...staffUp, wrap(async (req, res) => {
  const a = []; let w = '';
  if (req.query.status) { w = 'WHERE o.status=?'; a.push(req.query.status); }
  res.json(await withItems((await pool.query(`${baseSql} ${w} ORDER BY o.id DESC LIMIT 200`, a))[0]));
}));

const next = { Pending: ['Confirmed', 'Cancelled'], Confirmed: ['Preparing', 'Cancelled'], Preparing: ['Ready', 'Cancelled'], Ready: ['Completed', 'Cancelled'], Completed: [], Cancelled: [] };
router.patch('/:id/status', authenticate, validate(z.object({ status: z.enum(['Confirmed', 'Preparing', 'Ready', 'Completed', 'Cancelled']) })), wrap(async (req, res) => {
  const isStaff = ['staff', 'manager', 'admin'].includes(req.user.role);
  const result = await tx(async (c) => {
    const [[o]] = await c.query('SELECT * FROM orders WHERE id=? FOR UPDATE', [req.params.id]);
    if (!o) throw new HttpError(404, 'Order not found');
    if (!isStaff && !(o.customer_id === req.user.id && o.status === 'Pending' && req.body.status === 'Cancelled')) throw new HttpError(403, 'Not allowed');
    if (!next[o.status].includes(req.body.status)) throw new HttpError(409, `Cannot change ${o.status} -> ${req.body.status}`);
    if (req.body.status === 'Completed') {
      if (o.payment_method === 'QR Payment' && o.payment_status !== 'paid') throw new HttpError(409, 'Confirm the QR payment before completing this order');
      const [items] = await c.query('SELECT product_id,size_id,qty FROM order_items WHERE order_id=?', [o.id]);
      const { tracked, recipe } = await split(c, items);
      await deductProducts(c, tracked, o.id, req.user.id);
      await deductStock(c, await computeNeed(c, recipe), o.id, req.user.id);
      // revenue = completed sales; the UNIQUE(order_id) on income prevents double counting
      const [cats] = await c.query(`SELECT c.income_category cat, SUM(oi.qty*oi.unit_price) amt FROM order_items oi JOIN products p ON p.id=oi.product_id JOIN categories c ON c.id=p.category_id WHERE oi.order_id=? GROUP BY c.income_category ORDER BY amt DESC`, [o.id]);
      await c.query('INSERT INTO income (income_date,category,amount,description,order_id,created_by) VALUES (CURDATE(),?,?,?,?,?)', [cats[0].cat, o.total - o.delivery_fee, `Order #${o.id}`, o.id, req.user.id]);
      // note: delivery fee is recorded separately below, keeping "Delivery income" reportable; unique key is on the sale row only
      if (o.delivery_fee > 0) await c.query('INSERT INTO income (income_date,category,amount,description,created_by) VALUES (CURDATE(),"Delivery income",?,?,?)', [o.delivery_fee, `Delivery fee, order #${o.id}`, req.user.id]);
      await c.query('UPDATE orders SET payment_status="paid" WHERE id=?', [o.id]);
      await c.query('UPDATE payments SET status="paid", paid_at=NOW() WHERE order_id=?', [o.id]);
    }
    await c.query('UPDATE orders SET status=? WHERE id=?', [req.body.status, o.id]);
    await audit(c, req.user.id, 'order_status', 'order', o.id, { from: o.status, to: req.body.status });
    return { id: o.id, status: req.body.status, customer_id: o.customer_id };
  });
  const io = req.app.get('io'); io.to('user:' + result.customer_id).emit('order:update', result); io.to('staff').emit('order:update', result);
  res.json(result);
}));

// ---------- QR payment (ABA KHQR) ----------
// 1) customer scans the shop QR, pays in their banking app, then presses "I have paid"
router.post('/:id/payment-submitted', authenticate, requireRole('customer'), wrap(async (req, res) => {
  const [[o]] = await pool.query('SELECT id,customer_id,payment_method,payment_status,status,total FROM orders WHERE id=?', [req.params.id]);
  if (!o || o.customer_id !== req.user.id) throw new HttpError(404, 'Order not found');
  if (o.payment_method !== 'QR Payment') throw new HttpError(400, 'This order is not paid by QR');
  if (o.status === 'Cancelled') throw new HttpError(409, 'This order is cancelled');
  if (o.payment_status === 'paid') return res.json({ payment_status: 'paid' });
  await pool.query("UPDATE orders SET payment_status='submitted' WHERE id=?", [o.id]);
  req.app.get('io').to('staff').emit('payment:submitted', { id: o.id, total: o.total });
  res.json({ payment_status: 'submitted' });
}));
// 2) staff checks the money arrived in the bank app, then confirms (or rejects)
router.post('/:id/confirm-payment', ...staffUp, wrap(async (req, res) => {
  const out = await tx(async (c) => {
    const [[o]] = await c.query('SELECT id,customer_id,total,status,payment_method FROM orders WHERE id=? FOR UPDATE', [req.params.id]);
    if (!o) throw new HttpError(404, 'Order not found');
    if (o.status === 'Cancelled') throw new HttpError(409, 'This order is cancelled');
    await c.query("UPDATE orders SET payment_status='paid' WHERE id=?", [o.id]);
    await c.query("UPDATE payments SET status='paid', paid_at=NOW() WHERE order_id=?", [o.id]);
    await audit(c, req.user.id, 'confirm_payment', 'order', o.id, { total: o.total });
    return o;
  });
  const io = req.app.get('io'); io.to('user:' + out.customer_id).emit('payment:confirmed', { id: out.id, total: out.total }); io.to('staff').emit('order:update', { id: out.id });
  res.json({ ok: true });
}));
router.post('/:id/reject-payment', ...staffUp, wrap(async (req, res) => {
  const [[o]] = await pool.query('SELECT id,customer_id,payment_status FROM orders WHERE id=?', [req.params.id]);
  if (!o) throw new HttpError(404, 'Order not found');
  if (o.payment_status === 'paid') throw new HttpError(409, 'Payment already confirmed');
  await pool.query("UPDATE orders SET payment_status='unpaid' WHERE id=?", [o.id]);
  await audit(pool, req.user.id, 'reject_payment', 'order', o.id);
  req.app.get('io').to('user:' + o.customer_id).emit('payment:rejected', { id: o.id }); res.json({ ok: true });
}));
module.exports = router;
