const { z } = require('zod');
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
// validate(schema) parses req.body and replaces it with the cleaned value
const validate = (schema) => (req, _res, next) => {
  const r = schema.safeParse(req.body);
  if (!r.success) return next(new HttpError(400, r.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')));
  req.body = r.data; next();
};
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD');
const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
async function audit(conn, userId, action, entity, entityId, details) {
  await conn.query('INSERT INTO audit_logs (user_id, action, entity, entity_id, details) VALUES (?,?,?,?,?)',
    [userId, action, entity, entityId || null, details ? JSON.stringify(details) : null]);
}
module.exports = { HttpError, wrap, validate, date, round, audit, z };
