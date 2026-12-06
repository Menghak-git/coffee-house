const router = require('express').Router();
const bcrypt = require('bcrypt');
const { pool, tx } = require('../config/db');
const { HttpError, wrap, validate, date, audit, z } = require('../utils/helpers');
const { managerUp, adminOnly } = require('../middleware/auth');

// ---------- Employees (manager + admin) ----------
const POS = ['Manager', 'Cashier', 'Barista', 'Chef', 'Waiter', 'Delivery Staff'];
const emp = z.object({ name: z.string().min(2).max(100), position: z.enum(POS), phone: z.string().max(30).optional(), salary: z.number().min(0), hired_on: date.optional(), user_id: z.number().int().nullable().optional() });
router.get('/employees', managerUp, wrap(async (_q, res) => res.json((await pool.query(
  `SELECT e.*, (SELECT COUNT(*) FROM attendance a WHERE a.employee_id=e.id AND a.status IN ('present','late') AND a.work_date>=DATE_FORMAT(CURDATE(),'%Y-%m-01')) days_present_month,
          (SELECT COUNT(*) FROM attendance a WHERE a.employee_id=e.id AND a.status='absent' AND a.work_date>=DATE_FORMAT(CURDATE(),'%Y-%m-01')) days_absent_month
   FROM employees e WHERE e.active=1 ORDER BY e.name`))[0])));
router.post('/employees', managerUp, validate(emp), wrap(async (req, res) => {
  const b = req.body; const [r] = await pool.query('INSERT INTO employees (name,position,phone,salary,hired_on,user_id) VALUES (?,?,?,?,?,?)', [b.name, b.position, b.phone || null, b.salary, b.hired_on || null, b.user_id || null]);
  await audit(pool, req.user.id, 'create', 'employee', r.insertId, { name: b.name }); res.status(201).json({ id: r.insertId });
}));
router.put('/employees/:id', managerUp, validate(emp), wrap(async (req, res) => {
  const b = req.body; await pool.query('UPDATE employees SET name=?,position=?,phone=?,salary=?,hired_on=? WHERE id=?', [b.name, b.position, b.phone || null, b.salary, b.hired_on || null, req.params.id]); res.json({ ok: true });
}));
router.delete('/employees/:id', managerUp, wrap(async (req, res) => { await pool.query('UPDATE employees SET active=0 WHERE id=?', [req.params.id]); res.json({ ok: true }); }));
router.post('/employees/:id/attendance', managerUp, validate(z.object({ work_date: date, status: z.enum(['present', 'late', 'absent', 'leave']), check_in: z.string().regex(/^\d{2}:\d{2}$/).optional(), check_out: z.string().regex(/^\d{2}:\d{2}$/).optional() })),
  wrap(async (req, res) => {
    const b = req.body; await pool.query('INSERT INTO attendance (employee_id,work_date,status,check_in,check_out) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status),check_in=VALUES(check_in),check_out=VALUES(check_out)', [req.params.id, b.work_date, b.status, b.check_in || null, b.check_out || null]); res.json({ ok: true });
  }));
router.get('/employees/:id/attendance', managerUp, wrap(async (req, res) => res.json((await pool.query('SELECT * FROM attendance WHERE employee_id=? ORDER BY work_date DESC LIMIT 60', [req.params.id]))[0])));
// Paying a salary creates an expense automatically
router.post('/employees/:id/pay-salary', managerUp, validate(z.object({ pay_date: date })), wrap(async (req, res) => {
  const [[e]] = await pool.query('SELECT name,salary FROM employees WHERE id=? AND active=1', [req.params.id]);
  if (!e || !(e.salary > 0)) throw new HttpError(400, 'Employee not found or salary is zero');
  await tx(async (c) => {
    await c.query('INSERT INTO expenses (expense_date,category,amount,description,employee_id,created_by) VALUES (?,?,?,?,?,?)', [req.body.pay_date, 'Employee salaries', e.salary, `Salary: ${e.name}`, req.params.id, req.user.id]);
    await audit(c, req.user.id, 'pay_salary', 'employee', +req.params.id, { amount: e.salary });
  }); res.json({ ok: true });
}));

// ---------- User accounts (admin only) ----------
router.get('/users', ...adminOnly, wrap(async (_q, res) => res.json((await pool.query('SELECT id,name,email,phone,role,active,created_at FROM users ORDER BY id DESC LIMIT 500'))[0])));
router.post('/users', ...adminOnly, validate(z.object({ name: z.string().min(2).max(100), email: z.string().email(), password: z.string().min(8).max(100), role: z.enum(['admin', 'manager', 'staff', 'customer']) })),
  wrap(async (req, res) => {
    const b = req.body; const [[ex]] = await pool.query('SELECT id FROM users WHERE email=?', [b.email]); if (ex) throw new HttpError(409, 'Email already used');
    const [r] = await pool.query('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)', [b.name, b.email, await bcrypt.hash(b.password, 12), b.role]);
    await audit(pool, req.user.id, 'create_user', 'user', r.insertId, { role: b.role }); res.status(201).json({ id: r.insertId });
  }));
router.patch('/users/:id', ...adminOnly, validate(z.object({ role: z.enum(['admin', 'manager', 'staff', 'customer']).optional(), active: z.boolean().optional() })), wrap(async (req, res) => {
  if (+req.params.id === req.user.id) throw new HttpError(400, 'You cannot change your own role or status');
  const b = req.body; if (b.role) await pool.query('UPDATE users SET role=? WHERE id=?', [b.role, req.params.id]); if (b.active !== undefined) await pool.query('UPDATE users SET active=? WHERE id=?', [b.active ? 1 : 0, req.params.id]);
  await audit(pool, req.user.id, 'update_user', 'user', +req.params.id, b); res.json({ ok: true });
}));
router.get('/audit-logs', ...adminOnly, wrap(async (_q, res) => res.json((await pool.query('SELECT a.*, u.name user_name FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 300'))[0])));
module.exports = router;
