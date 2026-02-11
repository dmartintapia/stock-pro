SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS warehouses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    place TEXT NOT NULL DEFAULT '',
    sector TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sku TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    cost REAL NOT NULL DEFAULT 0,
    price REAL NOT NULL DEFAULT 0,
    min_stock INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stock (
    warehouse_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    qty INTEGER NOT NULL DEFAULT 0 CHECK (qty >= 0),
    PRIMARY KEY (warehouse_id, product_id),
    FOREIGN KEY (warehouse_id) REFERENCES warehouses (id),
    FOREIGN KEY (product_id) REFERENCES products (id)
);

CREATE TABLE IF NOT EXISTS movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    type TEXT NOT NULL CHECK (type IN ('in', 'out', 'transfer')),
    warehouse_from INTEGER,
    warehouse_to INTEGER,
    product_id INTEGER NOT NULL,
    qty INTEGER NOT NULL CHECK (qty > 0),
    note TEXT,
    FOREIGN KEY (warehouse_from) REFERENCES warehouses (id),
    FOREIGN KEY (warehouse_to) REFERENCES warehouses (id),
    FOREIGN KEY (product_id) REFERENCES products (id),
    CHECK (
        (type = 'in' AND warehouse_to IS NOT NULL AND warehouse_from IS NULL) OR
        (type = 'out' AND warehouse_from IS NOT NULL AND warehouse_to IS NULL) OR
        (type = 'transfer' AND warehouse_from IS NOT NULL AND warehouse_to IS NOT NULL AND warehouse_from <> warehouse_to)
    )
);

CREATE TRIGGER IF NOT EXISTS trg_movements_in_stock
AFTER INSERT ON movements
WHEN NEW.type = 'in'
BEGIN
    INSERT INTO stock (warehouse_id, product_id, qty)
    VALUES (NEW.warehouse_to, NEW.product_id, NEW.qty)
    ON CONFLICT(warehouse_id, product_id) DO UPDATE SET qty = qty + NEW.qty;
END;

CREATE TRIGGER IF NOT EXISTS trg_movements_out_validate
BEFORE INSERT ON movements
WHEN NEW.type IN ('out', 'transfer')
BEGIN
    SELECT
        CASE
            WHEN COALESCE((
                SELECT qty
                FROM stock
                WHERE warehouse_id = NEW.warehouse_from
                AND product_id = NEW.product_id
            ), 0) < NEW.qty
            THEN RAISE(ABORT, 'insufficient stock')
        END;
END;

CREATE TRIGGER IF NOT EXISTS trg_movements_out_stock
AFTER INSERT ON movements
WHEN NEW.type IN ('out', 'transfer')
BEGIN
    INSERT INTO stock (warehouse_id, product_id, qty)
    VALUES (NEW.warehouse_from, NEW.product_id, 0)
    ON CONFLICT(warehouse_id, product_id) DO NOTHING;

    UPDATE stock
    SET qty = qty - NEW.qty
    WHERE warehouse_id = NEW.warehouse_from
    AND product_id = NEW.product_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_movements_transfer_in_stock
AFTER INSERT ON movements
WHEN NEW.type = 'transfer'
BEGIN
    INSERT INTO stock (warehouse_id, product_id, qty)
    VALUES (NEW.warehouse_to, NEW.product_id, NEW.qty)
    ON CONFLICT(warehouse_id, product_id) DO UPDATE SET qty = qty + NEW.qty;
END;
"""
