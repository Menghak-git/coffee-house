USE coffee_house;
ALTER TABLE products
  ADD COLUMN track_stock TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN stock_qty INT NOT NULL DEFAULT 0,
  ADD COLUMN min_stock INT NOT NULL DEFAULT 0;
ALTER TABLE products ADD CONSTRAINT chk_products_stock CHECK (stock_qty >= 0);
CREATE TABLE product_stock_transactions (
  id INT AUTO_INCREMENT PRIMARY KEY, product_id INT NOT NULL, type ENUM('restock','sale','adjustment','waste') NOT NULL,
  qty_change INT NOT NULL, ref_type VARCHAR(30), ref_id INT, note VARCHAR(255), created_by INT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id), INDEX (product_id, created_at)
);
UPDATE products SET track_stock=1, stock_qty=20, min_stock=5 WHERE name IN ('Butter Croissant','Chocolate Brownie');
