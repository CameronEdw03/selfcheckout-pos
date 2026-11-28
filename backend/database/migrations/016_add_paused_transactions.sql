USE selfcheckout_pos;

CREATE TABLE IF NOT EXISTS paused_transactions (
    user_id INT PRIMARY KEY,
    paused_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS paused_transaction_items (
    paused_item_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    product_id INT NOT NULL,
    quantity INT NOT NULL,
    discounted_price DECIMAL(10,2) NULL,
    discount_reason VARCHAR(500) NULL,
    discounted_by VARCHAR(50) NULL,
    FOREIGN KEY (user_id)
        REFERENCES paused_transactions(user_id)
        ON DELETE CASCADE,
    FOREIGN KEY (product_id)
        REFERENCES products(product_id),
    CHECK (quantity > 0)
);