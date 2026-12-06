const router = require('express').Router();
const { pool, tx } = require('../config/db');
const { HttpError, wrap, validate, date, round, audit, z } = require('../utils/helpers');
const { managerUp, staffUp } = require('../middleware/auth');
const { computeNeed, deductStock } = require('../utils/stock');

// ---------- Ingredients / stock ----------
router.get('/ingredients', staffUp, wrap(async (_q, res) => res.json((await pool.query(
  `SELECT *, (stock_qty <= min_qty) AS low_stock, (expiry_date IS NOT NULL AND expiry_date < CURDATE()) AS expired FROM ingredients WHERE active=1 ORDER BY name`))[0])));
const ing = z.object({ name: z.string().min(2).max(100), unit: z.string().min(1).max(20), min_qty: z.number().min(0),
  expense_category: z.enum(['Coffee ingredients', 'Food ingredients', 'Packaging', 'Other expenses']).default('Coffee ingredients'), expiry_date: date.nullable().optional() });
router.post('/ingredients', managerUp, validate(ing), wrap(async (req, res) => {
  const b = req.body; const [r] = await pool.query('INSERT INTO ingredients (name,unit,min_qty,expense_category,expiry_date) VALUES (?,?,?,?,?)', [b.name, b.unit, b.min_qty, b.expense_category, b.expiry_date || null]);
  await audit(pool, req.user.id, 'create', 'ingredient', r.insertId, b); res.status(201).json({ id: r.insertId });
}));
router.put('/ingredients/:id', managerUp, validate(ing), wrap(async (req, res) => {
  const b = req.body; await pool.query('UPDATE ingredients SET name=?,unit=?,min_qty=?,expense_category=?,expiry_date=? WHERE id=?', [b.name, b.unit, b.min_qty, b.expense_category, b.expiry_date || null, req.params.id]);
  res.json({ ok: true });
}));
router.get('/alerts', staffUp, wrap(async (_q, res) => {
  const [low] = await pool.query('SELECT id,name,unit,stock_qty,min_qty FROM ingredients WHERE active=1 AND stock_qty<=min_qty ORDER BY name');
  const [exp] = await pool.query('SELECT id,name,expiry_date FROM ingredients WHERE active=1 AND expiry_date IS NOT NULL AND expiry_date<=DATE_ADD(CURDATE(), INTERVAL 7 DAY) ORDER BY expiry_date');
  res.json({ low, expiring: exp });
}));
// Manual correction or waste (spoiled / expired). Never lets stock go below zero.
router.post('/ingredients/:id/adjust', managerUp, validate(z.object({ type: z.enum(['adjustment', 'waste']), qty_change: z.number().refine(n => n !== 0), note: z.string().max(255).optional() })),
  wrap(async (req, res) => {
    await tx(async (c) => {
      const [[i]] = await c.query('SELECT stock_qty FROM ingredients WHERE id=? FOR UPDATE', [req.params.id]);
      if (!i) throw new HttpError(404, 'Ingredient not found');
      const change = req.body.type === 'waste' ? -Math.abs(req.body.qty_change) : req.body.qty_change;
      if (i.stock_qty + change < 0) throw new HttpError(409, 'Stock cannot go below zero');
      await c.query('UPDATE ingredients SET stock_qty=stock_qty+? WHERE id=?', [change, req.params.id]);
      await c.query('INSERT INTO stock_transactions (ingredient_id,type,qty_change,note,created_by) VALUES (?,?,?,?,?)', [req.params.id, req.body.type, change, req.body.note || null, req.user.id]);
      await audit(c, req.user.id, req.body.type, 'ingredient', +req.params.id, { change });
    }); res.json({ ok: true });
  }));
router.get('/stock-history', managerUp, wrap(async (req, res) => {
  const a = []; let w = '';
  if (req.query.ingredient_id) { w = 'WHERE t.ingredient_id=?'; a.push(+req.query.ingredient_id); }
  res.json((await pool.query(`SELECT t.*, i.name ingredient, i.unit FROM stock_transactions t JOIN ingredients i ON i.id=t.ingredient_id ${w} ORDER BY t.id DESC LIMIT 300`, a))[0]);
}));


// ---------- Product stock (counted items such as croissants, brownies, bottled drinks) ----------
router.get('/products', staffUp, wrap(async (_q, res) => res.json((await pool.query(
  `SELECT p.id,p.name,c.name category,p.track_stock,p.stock_qty,p.min_stock,(p.track_stock=1 AND p.stock_qty<=p.min_stock) low_stock
   FROM products p JOIN categories c ON c.id=p.category_id WHERE p.is_active=1 ORDER BY p.track_stock DESC, p.name`))[0])));
router.put('/products/:id/tracking', managerUp, validate(z.object({ track_stock: z.boolean(), min_stock: z.number().int().min(0) })), wrap(async (req, res) => {
  await pool.query('UPDATE products SET track_stock=?, min_stock=? WHERE id=?', [req.body.track_stock ? 1 : 0, req.body.min_stock, req.params.id]);
  await audit(pool, req.user.id, 'product_tracking', 'product', +req.params.id, req.body); res.json({ ok: true });
}));
// restock (+), adjustment (+/-), waste (-). "use_recipe" also deducts the ingredients needed to make the new pieces.
router.post('/products/:id/stock', managerUp, validate(z.object({ type: z.enum(['restock', 'adjustment', 'waste']), qty_change: z.number().int().refine(n => n !== 0), use_recipe: z.boolean().default(false), note: z.string().max(255).optional() })),
  wrap(async (req, res) => {
    const b = req.body;
    await tx(async (c) => {
      const [[p]] = await c.query('SELECT name,track_stock,stock_qty FROM products WHERE id=? FOR UPDATE', [req.params.id]);
      if (!p) throw new HttpError(404, 'Product not found');
      if (!p.track_stock) throw new HttpError(400, 'Turn on stock tracking for this product first');
      const change = b.type === 'waste' ? -Math.abs(b.qty_change) : b.type === 'restock' ? Math.abs(b.qty_change) : b.qty_change;
      if (p.stock_qty + change < 0) throw new HttpError(409, 'Stock cannot go below zero');
      if (b.use_recipe && change > 0) await deductStock(c, await computeNeed(c, [{ product_id: +req.params.id, size_id: null, qty: change }]), +req.params.id, req.user.id, 'production');
      await c.query('UPDATE products SET stock_qty=stock_qty+? WHERE id=?', [change, req.params.id]);
      await c.query('INSERT INTO product_stock_transactions (product_id,type,qty_change,note,created_by) VALUES (?,?,?,?,?)', [req.params.id, b.type, change, b.note || null, req.user.id]);
      await audit(c, req.user.id, 'product_' + b.type, 'product', +req.params.id, { change });
    }); res.json({ ok: true });
  }));
router.get('/product-stock-history', managerUp, wrap(async (_q, res) => res.json((await pool.query(
  'SELECT t.*, p.name product FROM product_stock_transactions t JOIN products p ON p.id=t.product_id ORDER BY t.id DESC LIMIT 300'))[0])));

// ---------- Suppliers ----------
const sup = z.object({ name: z.string().min(2).max(120), phone: z.string().max(30).optional(), email: z.string().email().optional().or(z.literal('')), address: z.string().max(255).optional() });
router.get('/suppliers', managerUp, wrap(async (_q, res) => res.json((await pool.query('SELECT * FROM suppliers WHERE active=1 ORDER BY name'))[0])));
router.post('/suppliers', managerUp, validate(sup), wrap(async (req, res) => {
  const b = req.body; const [r] = await pool.query('INSERT INTO suppliers (name,phone,email,address) VALUES (?,?,?,?)', [b.name, b.phone || null, b.email || null, b.address || null]); res.status(201).json({ id: r.insertId });
}));
router.put('/suppliers/:id', managerUp, validate(sup), wrap(async (req, res) => {
  const b = req.body; await pool.query('UPDATE suppliers SET name=?,phone=?,email=?,address=? WHERE id=?', [b.name, b.phone || null, b.email || null, b.address || null, req.params.id]); res.json({ ok: true });
}));
router.delete('/suppliers/:id', managerUp, wrap(async (req, res) => { await pool.query('UPDATE suppliers SET active=0 WHERE id=?', [req.params.id]); res.json({ ok: true }); }));

// ---------- Purchases: buying coffee beans & other materials ----------
// One transaction does it all: save purchase -> add stock -> log stock history -> record EXPENSE(s).
const purchase = z.object({ supplier_id: z.number().int().nullable().optional(), purchase_date: date, note: z.string().max(255).optional(),
  items: z.array(z.object({ ingredient_id: z.number().int(), qty: z.number().positive(), unit_cost: z.number().positive(), expiry_date: date.nullable().optional() })).min(1) });
router.post('/purchases', managerUp, validate(purchase), wrap(async (req, res) => {
  const b = req.body;
  const id = await tx(async (c) => {
    const total = round(b.items.reduce((s, i) => s + i.qty * i.unit_cost, 0), 2);
    const [p] = await c.query('INSERT INTO supplier_purchases (supplier_id,purchase_date,total,note,created_by) VALUES (?,?,?,?,?)', [b.supplier_id || null, b.purchase_date, total, b.note || null, req.user.id]);
    const byCat = {};
    for (const i of b.items) {
      const [[ig]] = await c.query('SELECT name,expense_category FROM ingredients WHERE id=? FOR UPDATE', [i.ingredient_id]);
      if (!ig) throw new HttpError(404, `Ingredient ${i.ingredient_id} not found`);
      await c.query('INSERT INTO purchase_items (purchase_id,ingredient_id,qty,unit_cost,expiry_date) VALUES (?,?,?,?,?)', [p.insertId, i.ingredient_id, i.qty, i.unit_cost, i.expiry_date || null]);
      await c.query('UPDATE ingredients SET stock_qty=stock_qty+?, unit_cost=?, expiry_date=COALESCE(?,expiry_date) WHERE id=?', [i.qty, i.unit_cost, i.expiry_date || null, i.ingredient_id]);
      await c.query('INSERT INTO stock_transactions (ingredient_id,type,qty_change,ref_type,ref_id,created_by) VALUES (?,"purchase",?,"purchase",?,?)', [i.ingredient_id, i.qty, p.insertId, req.user.id]);
      byCat[ig.expense_category] = (byCat[ig.expense_category] || 0) + i.qty * i.unit_cost;
    }
    for (const [cat, amt] of Object.entries(byCat))
      await c.query('INSERT INTO expenses (expense_date,category,amount,description,purchase_id,created_by) VALUES (?,?,?,?,?,?)', [b.purchase_date, cat, round(amt, 2), `Purchase #${p.insertId}`, p.insertId, req.user.id]);
    await audit(c, req.user.id, 'purchase', 'supplier_purchase', p.insertId, { total });
    return p.insertId;
  });
  res.status(201).json({ id });
}));
router.get('/purchases', managerUp, wrap(async (_q, res) => res.json((await pool.query(
  `SELECT p.*, s.name supplier, (SELECT GROUP_CONCAT(CONCAT(i.name,' x',pi.qty,i.unit) SEPARATOR ', ') FROM purchase_items pi JOIN ingredients i ON i.id=pi.ingredient_id WHERE pi.purchase_id=p.id) items
   FROM supplier_purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id ORDER BY p.purchase_date DESC, p.id DESC LIMIT 200`))[0])));
module.exports = router;
