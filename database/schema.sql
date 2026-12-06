CREATE DATABASE IF NOT EXISTS coffee_house CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE coffee_house;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  phone VARCHAR(30), address VARCHAR(255),
  role ENUM('admin','manager','staff','customer') NOT NULL DEFAULT 'customer',
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX (role)
);
CREATE TABLE categories (
  id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(80) NOT NULL UNIQUE, income_category VARCHAR(40) NOT NULL DEFAULT 'Food sales'
);
CREATE TABLE products (
  id INT AUTO_INCREMENT PRIMARY KEY, category_id INT NOT NULL, name VARCHAR(120) NOT NULL, description TEXT,
  base_price DECIMAL(10,2) NOT NULL, image_url VARCHAR(255), is_active TINYINT(1) DEFAULT 1, is_popular TINYINT(1) DEFAULT 0,
  track_stock TINYINT(1) NOT NULL DEFAULT 0, stock_qty INT NOT NULL DEFAULT 0 CHECK (stock_qty >= 0), min_stock INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (category_id) REFERENCES categories(id), INDEX (name), INDEX (category_id)
);
CREATE TABLE product_sizes (
  id INT AUTO_INCREMENT PRIMARY KEY, product_id INT NOT NULL, name VARCHAR(30) NOT NULL,
  price_delta DECIMAL(10,2) NOT NULL DEFAULT 0, recipe_multiplier DECIMAL(4,2) NOT NULL DEFAULT 1,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);
-- ingredients doubles as the inventory table (current stock lives here)
CREATE TABLE ingredients (
  id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL UNIQUE, unit VARCHAR(20) NOT NULL,
  stock_qty DECIMAL(12,3) NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  min_qty DECIMAL(12,3) NOT NULL DEFAULT 0, unit_cost DECIMAL(10,4) NOT NULL DEFAULT 0,
  expense_category VARCHAR(40) NOT NULL DEFAULT 'Coffee ingredients', expiry_date DATE NULL, active TINYINT(1) DEFAULT 1
);
CREATE TABLE product_recipes (
  id INT AUTO_INCREMENT PRIMARY KEY, product_id INT NOT NULL, ingredient_id INT NOT NULL, qty_per_unit DECIMAL(12,4) NOT NULL,
  UNIQUE (product_id, ingredient_id),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE, FOREIGN KEY (ingredient_id) REFERENCES ingredients(id)
);
CREATE TABLE suppliers (
  id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(120) NOT NULL, phone VARCHAR(30), email VARCHAR(150), address VARCHAR(255), active TINYINT(1) DEFAULT 1
);
CREATE TABLE supplier_purchases (
  id INT AUTO_INCREMENT PRIMARY KEY, supplier_id INT NULL, purchase_date DATE NOT NULL, total DECIMAL(12,2) NOT NULL,
  note VARCHAR(255), created_by INT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id), FOREIGN KEY (created_by) REFERENCES users(id), INDEX (purchase_date)
);
CREATE TABLE purchase_items (
  id INT AUTO_INCREMENT PRIMARY KEY, purchase_id INT NOT NULL, ingredient_id INT NOT NULL,
  qty DECIMAL(12,3) NOT NULL, unit_cost DECIMAL(10,4) NOT NULL, expiry_date DATE NULL,
  FOREIGN KEY (purchase_id) REFERENCES supplier_purchases(id) ON DELETE CASCADE, FOREIGN KEY (ingredient_id) REFERENCES ingredients(id)
);
CREATE TABLE stock_transactions (
  id INT AUTO_INCREMENT PRIMARY KEY, ingredient_id INT NOT NULL, type ENUM('purchase','usage','adjustment','waste') NOT NULL,
  qty_change DECIMAL(12,3) NOT NULL, ref_type VARCHAR(30), ref_id INT, note VARCHAR(255), created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (ingredient_id) REFERENCES ingredients(id), INDEX (ingredient_id, created_at)
);
CREATE TABLE product_stock_transactions (
  id INT AUTO_INCREMENT PRIMARY KEY, product_id INT NOT NULL, type ENUM('restock','sale','adjustment','waste') NOT NULL,
  qty_change INT NOT NULL, ref_type VARCHAR(30), ref_id INT, note VARCHAR(255), created_by INT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id), INDEX (product_id, created_at)
);
CREATE TABLE orders (
  id INT AUTO_INCREMENT PRIMARY KEY, customer_id INT NOT NULL, order_type ENUM('pickup','delivery') NOT NULL,
  delivery_address VARCHAR(255), payment_method VARCHAR(30) NOT NULL, payment_status ENUM('unpaid','submitted','paid') NOT NULL DEFAULT 'unpaid',
  status ENUM('Pending','Confirmed','Preparing','Ready','Completed','Cancelled') NOT NULL DEFAULT 'Pending',
  subtotal DECIMAL(10,2) NOT NULL, discount DECIMAL(10,2) NOT NULL DEFAULT 0, delivery_fee DECIMAL(10,2) NOT NULL DEFAULT 0,
  total DECIMAL(10,2) NOT NULL, note VARCHAR(255), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES users(id), INDEX (status), INDEX (created_at)
);
CREATE TABLE order_items (
  id INT AUTO_INCREMENT PRIMARY KEY, order_id INT NOT NULL, product_id INT NOT NULL, size_id INT NULL,
  product_name VARCHAR(120) NOT NULL, size_name VARCHAR(30), qty INT NOT NULL, unit_price DECIMAL(10,2) NOT NULL, options VARCHAR(255),
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE, FOREIGN KEY (product_id) REFERENCES products(id)
);
CREATE TABLE payments (
  id INT AUTO_INCREMENT PRIMARY KEY, order_id INT NOT NULL, method VARCHAR(30) NOT NULL, amount DECIMAL(10,2) NOT NULL,
  status ENUM('pending','paid','refunded') DEFAULT 'pending', paid_at TIMESTAMP NULL, FOREIGN KEY (order_id) REFERENCES orders(id)
);
CREATE TABLE income (
  id INT AUTO_INCREMENT PRIMARY KEY, income_date DATE NOT NULL, category VARCHAR(40) NOT NULL, amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
  description VARCHAR(255), order_id INT NULL UNIQUE, created_by INT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES orders(id), INDEX (income_date)
);
CREATE TABLE expenses (
  id INT AUTO_INCREMENT PRIMARY KEY, expense_date DATE NOT NULL, category VARCHAR(40) NOT NULL, amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
  description VARCHAR(255), purchase_id INT NULL, employee_id INT NULL, created_by INT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (purchase_id) REFERENCES supplier_purchases(id) ON DELETE CASCADE, INDEX (expense_date)
);
CREATE TABLE employees (
  id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NULL, name VARCHAR(100) NOT NULL,
  position ENUM('Manager','Cashier','Barista','Chef','Waiter','Delivery Staff') NOT NULL,
  phone VARCHAR(30), salary DECIMAL(10,2) NOT NULL DEFAULT 0, hired_on DATE, active TINYINT(1) DEFAULT 1,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE attendance (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, work_date DATE NOT NULL, check_in TIME, check_out TIME,
  status ENUM('present','late','absent','leave') DEFAULT 'present', UNIQUE (employee_id, work_date),
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
);
CREATE TABLE reviews (
  id INT AUTO_INCREMENT PRIMARY KEY, product_id INT NOT NULL, customer_id INT NOT NULL, rating TINYINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment VARCHAR(500), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE, FOREIGN KEY (customer_id) REFERENCES users(id)
);
CREATE TABLE promotions (
  id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(30) NOT NULL UNIQUE, title VARCHAR(120), discount_percent DECIMAL(5,2) NOT NULL,
  active TINYINT(1) DEFAULT 1, ends_on DATE NULL
);
CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY, user_id INT, action VARCHAR(60) NOT NULL, entity VARCHAR(40), entity_id INT, details TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX (created_at)
);

-- ---------- sample data (users are created by `npm run seed` so passwords are bcrypt-hashed) ----------
INSERT INTO categories (name, income_category) VALUES ('Coffee','Coffee sales'),('Tea','Tea sales'),('Milk Tea','Tea sales'),
 ('Smoothies','Other income'),('Fresh Juice','Other income'),('Bakery','Food sales'),('Food & Snacks','Food sales'),('Desserts','Food sales');
INSERT INTO ingredients (name, unit, stock_qty, min_qty, unit_cost, expense_category) VALUES
 ('Coffee Beans','g',5000,1000,0.025,'Coffee ingredients'),('Fresh Milk','ml',20000,4000,0.0015,'Coffee ingredients'),
 ('Sugar','g',6000,1000,0.0012,'Coffee ingredients'),('Tea Leaves','g',2000,300,0.03,'Coffee ingredients'),
 ('Chocolate','g',1500,300,0.012,'Food ingredients'),('Syrup','ml',3000,500,0.006,'Coffee ingredients'),
 ('Flour','g',8000,1500,0.001,'Food ingredients'),('Butter','g',2000,400,0.012,'Food ingredients'),
 ('Cups','pcs',400,100,0.06,'Packaging'),('Packaging','pcs',200,50,0.08,'Packaging');
INSERT INTO suppliers (name, phone, email) VALUES ('Highland Coffee Roasters','012345678','sales@highland.example'),('Daily Dairy Co.','098765432','orders@dailydairy.example');
INSERT INTO products (category_id, name, description, base_price, is_popular) VALUES
 (1,'Espresso','Rich double shot of house espresso.',2.00,0),(1,'Caffe Latte','Espresso with silky steamed milk.',3.00,1),
 (1,'Cappuccino','Equal parts espresso, milk and foam.',3.00,1),(2,'Green Tea','Fresh brewed green tea leaves.',2.20,0),
 (3,'Classic Milk Tea','Black tea with creamy milk.',2.80,1),(6,'Butter Croissant','Flaky all-butter croissant.',2.40,1),
 (8,'Chocolate Brownie','Dense, fudgy chocolate brownie.',2.50,0),(1,'Mocha','Espresso, chocolate and steamed milk.',3.50,0);
INSERT INTO product_sizes (product_id, name, price_delta, recipe_multiplier)
 SELECT p.id, s.n, s.d, s.m FROM products p JOIN (SELECT 'Small' n,0 d,1 m UNION SELECT 'Medium',0.5,1.3 UNION SELECT 'Large',1.0,1.6) s
 WHERE p.category_id IN (1,2,3);
INSERT INTO product_recipes (product_id, ingredient_id, qty_per_unit) VALUES
 (1,1,18),(1,9,1),(2,1,18),(2,2,200),(2,9,1),(3,1,18),(3,2,150),(3,9,1),(4,4,3),(4,9,1),
 (5,4,4),(5,2,120),(5,3,15),(5,9,1),(6,7,60),(6,8,35),(6,10,1),(7,5,40),(7,7,30),(7,8,20),(7,10,1),
 (8,1,18),(8,2,150),(8,5,20),(8,9,1);
UPDATE products SET track_stock=1, stock_qty=20, min_stock=5 WHERE id IN (6,7);
INSERT INTO promotions (code, title, discount_percent) VALUES ('WELCOME10','10% off your order',10);
INSERT INTO income (income_date, category, amount, description) VALUES (CURDATE(),'Other income',25.00,'Opening float');
INSERT INTO expenses (expense_date, category, amount, description) VALUES (CURDATE(),'Rent',500.00,'Monthly rent'),(CURDATE(),'Electricity',80.00,'Electric bill');
