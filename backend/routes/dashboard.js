const router = require('express').Router();
const { pool } = require('../config/db');
const { wrap } = require('../utils/helpers');
const { managerUp } = require('../middleware/auth');

router.get('/', managerUp, wrap(async (_q, res) => {
  const one = async (sql) => (await pool.query(sql))[0][0];
  const [rev, exp, orders, products, customers] = await Promise.all([
    one('SELECT COALESCE(SUM(amount),0) v FROM income'), one('SELECT COALESCE(SUM(amount),0) v FROM expenses'),
    one('SELECT COUNT(*) v FROM orders'), one('SELECT COUNT(*) v FROM products WHERE is_active=1'), one("SELECT COUNT(*) v FROM users WHERE role='customer'")]);
  const [daily] = await pool.query(`SELECT income_date d, SUM(amount) revenue FROM income WHERE income_date >= DATE_SUB(CURDATE(), INTERVAL 29 DAY) GROUP BY income_date ORDER BY d`);
  const [mi] = await pool.query(`SELECT DATE_FORMAT(income_date,'%Y-%m') m, SUM(amount) v FROM income WHERE income_date >= DATE_SUB(CURDATE(), INTERVAL 11 MONTH) GROUP BY m`);
  const [me] = await pool.query(`SELECT DATE_FORMAT(expense_date,'%Y-%m') m, SUM(amount) v FROM expenses WHERE expense_date >= DATE_SUB(CURDATE(), INTERVAL 11 MONTH) GROUP BY m`);
  const months = [...new Set([...mi, ...me].map(r => r.m))].sort();
  const monthly = months.map(m => { const r = (mi.find(x => x.m === m) || {}).v || 0, e = (me.find(x => x.m === m) || {}).v || 0; return { month: m, revenue: r, expenses: e, profit: Math.round((r - e) * 100) / 100 }; });
  const [expByCat] = await pool.query('SELECT category name, SUM(amount) value FROM expenses GROUP BY category ORDER BY value DESC');
  const [top] = await pool.query(`SELECT oi.product_name name, SUM(oi.qty) sold, SUM(oi.qty*oi.unit_price) revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status='Completed' GROUP BY oi.product_name ORDER BY sold DESC LIMIT 8`);
  const [low] = await pool.query('SELECT id,name,unit,stock_qty,min_qty FROM ingredients WHERE active=1 AND stock_qty<=min_qty ORDER BY name');
  const [lowP] = await pool.query("SELECT id,name,'pcs' unit,stock_qty,min_stock min_qty FROM products WHERE is_active=1 AND track_stock=1 AND stock_qty<=min_stock ORDER BY name");
  res.json({ totals: { revenue: rev.v, expenses: exp.v, profit: Math.round((rev.v - exp.v) * 100) / 100, orders: orders.v, products: products.v, customers: customers.v },
    daily, monthly, expensesByCategory: expByCat, topProducts: top, lowStock: [...low, ...lowP] });
}));
module.exports = router;
