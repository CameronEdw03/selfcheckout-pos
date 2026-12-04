USE selfcheckout_pos;

-- Store settings a manager can change from the dashboard.
-- Any setting missing from this table uses its default from backend/store_settings.py.
CREATE TABLE IF NOT EXISTS store_settings (
    setting_key VARCHAR(50) PRIMARY KEY,
    setting_value VARCHAR(255) NOT NULL,
    updated_by VARCHAR(50) NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Start with the values that used to be hardcoded. INSERT IGNORE keeps any values already set.
INSERT IGNORE INTO store_settings (setting_key, setting_value) VALUES
    ('store_name', 'Dallas College Library'),
    ('student_discount_percent', '10.00'),
    ('student_discount_category', 'Books'),
    ('return_window_days', '30'),
    ('non_returnable_categories', 'Snacks'),
    ('low_stock_threshold', '5'),
    ('low_stock_discount_percent', '5.00');
