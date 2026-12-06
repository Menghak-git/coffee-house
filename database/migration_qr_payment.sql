USE coffee_house;
ALTER TABLE orders MODIFY payment_status ENUM('unpaid','submitted','paid') NOT NULL DEFAULT 'unpaid';
