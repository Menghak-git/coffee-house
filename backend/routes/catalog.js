const router = require('express').Router();
const path = require('path'); const multer = require('multer');
const { pool, tx } = require('../config/db');
const { HttpError, wrap, validate, audit, z } = require('../utils/helpers');
const { authenticate, requireRole, managerUp } = require('../middleware/auth');

const upload = multer({
  storage: multer.diskStorage({ destination: path.join(__dirname, '../uploads'),
    filename: (_r, f, cb) => cb(null, Date.now() + '-' + Math.round(Math.random() * 1e6) + path.extname(f.originalname).toLowerCase()) }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_r, f, cb) => cb(/^image\/(jpeg|png|webp)$/.test(f.mimetype) ? null : new HttpError(400, 'Only jpg/png/webp images'), /^image\/(jpeg|png|webp)$/.test(f.mimetype)),
});

router.get('/categories', wrap(async (_q, res) => res.json((await pool.query('SELECT * FROM categories ORDER BY id'))[0])));
router.post('/categories', managerUp, validate(z.object({ name: z.string().min(2).max(80), income_category: z.string().max(40).default('Food sales') })),
  wrap(async (req, res) => { const [r] = await pool.query('INSERT INTO categories (name,income_category) VALUES (?,?)', [req.body.name, req.body.income_category]); res.status(201).json({ id: r.insertId }); }));
router.delete('/categories/:id', managerUp, wrap(async (req, res) => {
  const [[c]] = await pool.query('SELECT COUNT(*) n FROM products WHERE category_id=?', [req.params.id]);
  if (c.n) throw new HttpError(409, 'Category still has products');
  await pool.query('DELETE FROM categories WHERE id=?', [req.params.id]); res.json({ ok: true });
}));

// Public list (active only); managers can pass ?all=1 with a token via /products/admin/all
const listSql = `SELECT p.*, c.name category, (SELECT ROUND(AVG(rating),1) FROM reviews r WHERE r.product_id=p.id) rating,
  (SELECT COUNT(*) FROM reviews r WHERE r.product_id=p.id) review_count FROM products p JOIN categories c ON c.id=p.category_id`;
router.get('/products', wrap(async (req, res) => {
  const w = ['p.is_active=1'], a = [];
  if (req.query.search) { w.push('p.name LIKE ?'); a.push(`%${req.query.search}%`); }
  if (req.query.category) { w.push('p.category_id=?'); a.push(+req.query.category); }
  if (req.query.popular) w.push('p.is_popular=1');
  res.json((await pool.query(`${listSql} WHERE ${w.join(' AND ')} ORDER BY p.name`, a))[0]);
}));
router.get('/products/admin/all', managerUp, wrap(async (_q, res) => res.json((await pool.query(`${listSql} ORDER BY p.id DESC`))[0])));
router.get('/products/:id', wrap(async (req, res) => {
  const [[p]] = await pool.query(`${listSql} WHERE p.id=? AND p.is_active=1`, [req.params.id]);
  if (!p) throw new HttpError(404, 'Product not found');
  p.sizes = (await pool.query('SELECT id,name,price_delta FROM product_sizes WHERE product_id=?', [p.id]))[0];
  p.reviews = (await pool.query('SELECT r.rating,r.comment,r.created_at,u.name FROM reviews r JOIN users u ON u.id=r.customer_id WHERE r.product_id=? ORDER BY r.id DESC LIMIT 20', [p.id]))[0];
  res.json(p);
}));

const prod = z.object({ category_id: z.coerce.number().int(), name: z.string().min(2).max(120), description: z.string().max(2000).optional().default(''),
  base_price: z.coerce.number().positive().max(10000), is_active: z.coerce.number().min(0).max(1).default(1), is_popular: z.coerce.number().min(0).max(1).default(0) });
router.post('/products', managerUp, upload.single('image'), validate(prod), wrap(async (req, res) => {
  const b = req.body, img = req.file ? '/uploads/' + req.file.filename : null;
  const id = await tx(async (c) => {
    const [r] = await c.query('INSERT INTO products (category_id,name,description,base_price,image_url,is_active,is_popular) VALUES (?,?,?,?,?,?,?)', [b.category_id, b.name, b.description, b.base_price, img, b.is_active, b.is_popular]);
    await audit(c, req.user.id, 'create', 'product', r.insertId, { name: b.name }); return r.insertId;
  });
  res.status(201).json({ id });
}));
router.put('/products/:id', managerUp, upload.single('image'), validate(prod), wrap(async (req, res) => {
  const b = req.body;
  await pool.query('UPDATE products SET category_id=?,name=?,description=?,base_price=?,is_active=?,is_popular=?' + (req.file ? ',image_url=?' : '') + ' WHERE id=?',
    [b.category_id, b.name, b.description, b.base_price, b.is_active, b.is_popular, ...(req.file ? ['/uploads/' + req.file.filename] : []), req.params.id]);
  await audit(pool, req.user.id, 'update', 'product', +req.params.id, { name: b.name }); res.json({ ok: true });
}));
router.delete('/products/:id', managerUp, wrap(async (req, res) => {
  // Products referenced by past orders are deactivated, never hard-deleted, so history stays intact.
  const [[u]] = await pool.query('SELECT COUNT(*) n FROM order_items WHERE product_id=?', [req.params.id]);
  if (u.n) await pool.query('UPDATE products SET is_active=0 WHERE id=?', [req.params.id]);
  else await pool.query('DELETE FROM products WHERE id=?', [req.params.id]);
  await audit(pool, req.user.id, 'delete', 'product', +req.params.id, { softDeleted: !!u.n }); res.json({ ok: true, deactivated: !!u.n });
}));
router.get('/products/:id/recipe', managerUp, wrap(async (req, res) =>
  res.json((await pool.query('SELECT r.ingredient_id,i.name,i.unit,r.qty_per_unit FROM product_recipes r JOIN ingredients i ON i.id=r.ingredient_id WHERE r.product_id=?', [req.params.id]))[0])));
router.put('/products/:id/recipe', managerUp, validate(z.object({ items: z.array(z.object({ ingredient_id: z.number().int(), qty_per_unit: z.number().positive() })) })),
  wrap(async (req, res) => {
    await tx(async (c) => {
      await c.query('DELETE FROM product_recipes WHERE product_id=?', [req.params.id]);
      for (const i of req.body.items) await c.query('INSERT INTO product_recipes (product_id,ingredient_id,qty_per_unit) VALUES (?,?,?)', [req.params.id, i.ingredient_id, i.qty_per_unit]);
    }); res.json({ ok: true });
  }));

// Reviews: only customers who actually received the product can review it.
router.post('/products/:id/reviews', authenticate, requireRole('customer'), validate(z.object({ rating: z.number().int().min(1).max(5), comment: z.string().max(500).optional() })),
  wrap(async (req, res) => {
    const [[ok]] = await pool.query(`SELECT COUNT(*) n FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.customer_id=? AND o.status='Completed' AND i.product_id=?`, [req.user.id, req.params.id]);
    if (!ok.n) throw new HttpError(403, 'You can review products after a completed order');
    await pool.query('INSERT INTO reviews (product_id,customer_id,rating,comment) VALUES (?,?,?,?)', [req.params.id, req.user.id, req.body.rating, req.body.comment || null]);
    res.status(201).json({ ok: true });
  }));
module.exports = router;
