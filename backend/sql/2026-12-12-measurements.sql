-- Measurement sheets for made-to-measure pieces.
-- The app also applies this at boot (backend/routes/measurements.js,
-- ensureMeasurementSchema). This file is the record of the change, for a
-- database that is migrated by hand.
--
-- Every statement is safe to run twice: ALTER TABLE ... ADD COLUMN is guarded by
-- the reader in the app, and the tables use IF NOT EXISTS.

ALTER TABLE products
    ADD COLUMN product_type VARCHAR(24) NOT NULL DEFAULT 'stock',
    ADD COLUMN lead_time_days INT DEFAULT NULL,
    ADD COLUMN fit_options VARCHAR(120) DEFAULT NULL;

ALTER TABLE orders
    ADD COLUMN deposit_amount DECIMAL(10,2) DEFAULT NULL,
    ADD COLUMN deposit_paid TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN deposit_paid_at DATETIME DEFAULT NULL,
    ADD COLUMN balance_amount DECIMAL(10,2) DEFAULT NULL,
    ADD COLUMN delivered_at DATETIME DEFAULT NULL;

ALTER TABLE cart_items
    ADD COLUMN measurement_profile_id INT DEFAULT NULL;

ALTER TABLE order_items
    ADD COLUMN measurement_profile_id INT DEFAULT NULL,
    ADD COLUMN deposit_paid TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN sheet_status VARCHAR(16) NOT NULL DEFAULT 'pending';

CREATE TABLE IF NOT EXISTS measurement_profiles (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_email VARCHAR(255) NOT NULL,
    garment_type VARCHAR(32) NOT NULL,
    method VARCHAR(16) NOT NULL,
    unit VARCHAR(8) NOT NULL DEFAULT 'cm',
    values_json JSON NOT NULL,
    ai_json JSON,
    flags_json JSON,
    fit_preference VARCHAR(16),
    height_cm SMALLINT,
    status VARCHAR(24) NOT NULL DEFAULT 'draft',
    reviewer_email VARCHAR(255),
    review_note TEXT,
    reviewed_at DATETIME,
    version INT NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_owner (user_email, garment_type, status),
    INDEX idx_queue (status, created_at)
);

CREATE TABLE IF NOT EXISTS measurement_media (
    id INT AUTO_INCREMENT PRIMARY KEY,
    profile_id INT NOT NULL,
    kind VARCHAR(16) NOT NULL,
    public_id VARCHAR(255) NOT NULL,
    bytes INT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    delete_after DATE NOT NULL,
    deleted_at DATETIME,
    FOREIGN KEY (profile_id) REFERENCES measurement_profiles(id) ON DELETE CASCADE,
    INDEX idx_retention (delete_after, deleted_at)
);

CREATE TABLE IF NOT EXISTS measurement_snapshots (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_item_id INT NOT NULL,
    profile_id INT NOT NULL,
    user_email VARCHAR(255) NOT NULL,
    garment_type VARCHAR(32) NOT NULL,
    values_json JSON NOT NULL,
    fit_preference VARCHAR(16),
    reviewer_email VARCHAR(255),
    approved_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_item (order_item_id),
    FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS garment_checks (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_item_id INT NOT NULL,
    values_json JSON NOT NULL,
    tolerance_cm DECIMAL(4,2) NOT NULL DEFAULT 1.00,
    passed TINYINT(1) NOT NULL,
    measured_by VARCHAR(255),
    measured_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    note TEXT,
    UNIQUE KEY uniq_item (order_item_id),
    FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS fit_cases (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_item_id INT NOT NULL,
    user_email VARCHAR(255) NOT NULL,
    kind VARCHAR(24) NOT NULL,
    reason TEXT,
    free_adjustment TINYINT(1) NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL DEFAULT 'open',
    cost_egp DECIMAL(10,2),
    opened_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    first_reply_at DATETIME,
    sla_due_at DATETIME NOT NULL,
    resolved_at DATETIME,
    INDEX idx_open (status, sla_due_at),
    FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE
);
