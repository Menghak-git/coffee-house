const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { HttpError, wrap } = require('../utils/helpers');

// Verifies the JWT and reloads the user so deactivated/changed accounts lose access immediately.
const authenticate = wrap(async (req, _res, next) => {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) throw new HttpError(401, 'Login required');
  let p; try { p = jwt.verify(h.slice(7), process.env.JWT_SECRET); } catch { throw new HttpError(401, 'Invalid or expired token'); }
  const [[u]] = await pool.query('SELECT id,name,email,role,active FROM users WHERE id=?', [p.id]);
  if (!u || !u.active) throw new HttpError(401, 'Account disabled');
  req.user = u; next();
});
// Role groups: customers can NEVER pass requireRole(...) for these.
const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user.role) ? next() : next(new HttpError(403, 'You do not have permission'));
const staffUp = [authenticate, requireRole('staff', 'manager', 'admin')];
const managerUp = [authenticate, requireRole('manager', 'admin')];
const adminOnly = [authenticate, requireRole('admin')];
const signToken = (u) => jwt.sign({ id: u.id }, process.env.JWT_SECRET, { expiresIn: '8h' });
module.exports = { authenticate, requireRole, staffUp, managerUp, adminOnly, signToken };
