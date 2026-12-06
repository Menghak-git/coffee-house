// Creates demo accounts with bcrypt-hashed passwords. Run AFTER importing database/schema.sql
require('dotenv').config(); const bcrypt = require('bcrypt'); const { pool } = require('../config/db');
const users = [['Admin', 'admin@coffee.test', 'Admin12345', 'admin'], ['Mara Manager', 'manager@coffee.test', 'Manager12345', 'manager'],
  ['Sam Staff', 'staff@coffee.test', 'Staff12345', 'staff'], ['Chris Customer', 'customer@coffee.test', 'Customer12345', 'customer']];
(async () => {
  for (const [n, e, p, r] of users)
    await pool.query('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE role=VALUES(role)', [n, e, await bcrypt.hash(p, 12), r]);
  await pool.query("INSERT IGNORE INTO employees (id,name,position,salary,hired_on) VALUES (1,'Mara Manager','Manager',900,'2024-01-01'),(2,'Lina Barista','Barista',500,'2024-03-01'),(3,'Dara Cashier','Cashier',450,'2024-05-01')");
  console.log('Seeded demo users:'); users.forEach(u => console.log(' ', u[1], u[2], `(${u[3]})`)); process.exit(0);
})();
