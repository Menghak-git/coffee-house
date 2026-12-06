const { HttpError, round } = require('./helpers');

// Ingredient needs for [{product_id,size_id,qty}] based on recipes * size multiplier
async function computeNeed(c, items) {
  const need = {};
  for (const it of items) {
    let m = 1;
    if (it.size_id) { const [[s]] = await c.query('SELECT recipe_multiplier m FROM product_sizes WHERE id=?', [it.size_id]); m = s ? s.m : 1; }
    const [rs] = await c.query('SELECT ingredient_id,qty_per_unit FROM product_recipes WHERE product_id=?', [it.product_id]);
    for (const r of rs) need[r.ingredient_id] = (need[r.ingredient_id] || 0) + r.qty_per_unit * m * it.qty;
  }
  return need;
}
// Deduct ingredients (rows locked in id order). Throws 409 instead of going negative.
async function deductStock(c, need, refId, userId, refType = 'order') {
  for (const id of Object.keys(need).map(Number).sort((a, b) => a - b)) {
    const q = round(need[id]);
    const [[i]] = await c.query('SELECT name,stock_qty FROM ingredients WHERE id=? FOR UPDATE', [id]);
    if (i.stock_qty < q) throw new HttpError(409, `Not enough ${i.name} in stock (need ${q}, have ${i.stock_qty})`);
    await c.query('UPDATE ingredients SET stock_qty=stock_qty-? WHERE id=?', [q, id]);
    await c.query('INSERT INTO stock_transactions (ingredient_id,type,qty_change,ref_type,ref_id,created_by) VALUES (?,"usage",?,?,?,?)', [id, -q, refType, refId, userId]);
  }
}
// Products with track_stock=1 keep their own counted stock (e.g. croissants); the rest are made from recipes.
async function split(c, items) {
  const tracked = {}, recipe = [];
  for (const it of items) {
    const [[p]] = await c.query('SELECT track_stock FROM products WHERE id=?', [it.product_id]);
    if (p && p.track_stock) tracked[it.product_id] = (tracked[it.product_id] || 0) + it.qty; else recipe.push(it);
  }
  return { tracked, recipe };
}
async function checkProducts(c, tracked) {
  for (const [id, q] of Object.entries(tracked)) {
    const [[p]] = await c.query('SELECT name,stock_qty FROM products WHERE id=?', [id]);
    if (p.stock_qty < q) throw new HttpError(409, `${p.name}: only ${p.stock_qty} left`);
  }
}
async function deductProducts(c, tracked, orderId, userId) {
  for (const id of Object.keys(tracked).map(Number).sort((a, b) => a - b)) {
    const q = tracked[id];
    const [[p]] = await c.query('SELECT name,stock_qty FROM products WHERE id=? FOR UPDATE', [id]);
    if (p.stock_qty < q) throw new HttpError(409, `Not enough ${p.name} in stock (need ${q}, have ${p.stock_qty})`);
    await c.query('UPDATE products SET stock_qty=stock_qty-? WHERE id=?', [q, id]);
    await c.query('INSERT INTO product_stock_transactions (product_id,type,qty_change,ref_type,ref_id,created_by) VALUES (?,"sale",?,"order",?,?)', [id, -q, orderId, userId]);
  }
}
module.exports = { computeNeed, deductStock, split, checkProducts, deductProducts };
