# Brew & Co. – Coffee House Management & Online Ordering System
React + Tailwind + Recharts · Node/Express · MySQL 8 (8.0.16+) · JWT + bcrypt · Socket.IO · Multer · ExcelJS/PDFKit

## Run it
```bash
# 1. Database
mysql -u root -p < database/schema.sql

# 2. Backend
cd backend && cp .env.example .env      # set DB_* and a long JWT_SECRET
npm install && npm run seed && npm start   # seed creates demo accounts

# 3. Frontend (new terminal)
cd frontend && npm install && npm run dev   # http://localhost:5173
```
Demo logins (from `npm run seed` – change/delete before going live):
| Role | Email | Password |
|---|---|---|
| Admin | admin@coffee.test | Admin12345 |
| Manager | manager@coffee.test | Manager12345 |
| Staff | staff@coffee.test | Staff12345 |
| Customer | customer@coffee.test | Customer12345 |

## How money & stock flow
* **Buying materials** (Dashboard → Purchases): one transaction saves the purchase, **adds stock**, writes stock history, and **creates the expense** (grouped by Coffee ingredients / Food ingredients / Packaging).
* **Completing an order**: locks ingredient rows, **deducts stock from recipes × size multiplier** (409 error instead of negative stock), creates the **income** record (and delivery-fee income), marks payment paid.
* Revenue / expenses / profit and every chart are computed from the `income` and `expenses` tables. System-generated records (from orders/purchases) are locked from editing; only admins can delete manual records.
* Salary payment (Employees → Pay salary) creates a "Employee salaries" expense.

## Roles
Customers: shop, order, track, review. Staff: orders + view stock. Manager: everything operational and financial. Admin: also users, roles, audit log. Every protected API route checks the role server-side.

## Smoke-test checklist
1. Customer: register → add Latte to cart → checkout (try WELCOME10) → order shows *Pending*.
2. Manager: Orders → Accept → Preparing → Ready → Completed. Check Stock (beans/milk/cups down) and Finance (income up).
3. Manager: Purchases → buy 2000 g Coffee Beans → stock up, expense appears, profit drops.
4. Try to complete an order with insufficient stock → rejected, stock unchanged.
5. As customer, open `/api/dashboard` with your token → 403.

Not included yet: settings/payment-config UI and DB backup UI (use `mysqldump`), password reset email, a separate `roles/permissions` table (roles are an ENUM on `users`), image seeding.
