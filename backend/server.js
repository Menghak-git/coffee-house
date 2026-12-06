require('dotenv').config();
const express = require('express'); const http = require('http'); const path = require('path'); const cors = require('cors');
const helmet = require('helmet'); const rateLimit = require('express-rate-limit'); const jwt = require('jsonwebtoken');
const { Server } = require('socket.io'); const { pool } = require('./config/db');

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) { console.error('Set a long JWT_SECRET in .env'); process.exit(1); }
const app = express(); const server = http.createServer(app);
app.set('trust proxy', 1);   // we run behind nginx: needed for correct client IPs / rate limiting
const origins = (process.env.CLIENT_URL || '').split(',').map((s) => s.trim()).filter(Boolean);
const io = new Server(server, { cors: { origin: origins } }); app.set('io', io);

// Sockets: staff join the "staff" room; every user joins their own room for order updates
io.use(async (socket, next) => {
  try {
    const p = jwt.verify(socket.handshake.auth.token, process.env.JWT_SECRET);
    const [[u]] = await pool.query('SELECT id,role,active FROM users WHERE id=?', [p.id]); if (!u || !u.active) throw new Error('x');
    socket.user = u; next();
  } catch { next(new Error('unauthorized')); }
});
io.on('connection', (s) => { s.join('user:' + s.user.id); if (['staff', 'manager', 'admin'].includes(s.user.role)) s.join('staff'); });

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: origins })); app.use(express.json({ limit: '100kb' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 50 }), require('./routes/auth'));
app.use('/api', require('./routes/catalog'));
app.use('/api/inventory', require('./routes/inventory'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/finance', require('./routes/finance'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/admin', require('./routes/people'));
app.use('/api', (_q, _r, next) => next({ status: 404, message: 'Not found' }));
app.use((err, _req, res, _next) => {   // central error handler: never leaks stack traces / SQL
  const status = err.status || (err.code === 'ER_DUP_ENTRY' ? 409 : 500);
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Server error' : err.code === 'ER_DUP_ENTRY' ? 'Duplicate record' : err.message });
});
server.listen(process.env.PORT || 4000, () => console.log('API on port', process.env.PORT || 4000));
