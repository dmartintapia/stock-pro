import sqlite3
from pathlib import Path

from flask import current_app, g


def ensure_data_dir(app) -> None:
    db_file = Path(app.config["DATABASE"])
    db_file.parent.mkdir(parents=True, exist_ok=True)


def get_db() -> sqlite3.Connection:
    if "db" not in g:
        g.db = sqlite3.connect(current_app.config["DATABASE"])
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


def close_db(_=None) -> None:
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db() -> None:
    from .models import SCHEMA_SQL

    db = get_db()
    _rebuild_schema_if_legacy(db)
    db.executescript(SCHEMA_SQL)
    _ensure_warehouse_columns(db)
    db.commit()


def _table_columns(db: sqlite3.Connection, table_name: str) -> set[str]:
    rows = db.execute(f"PRAGMA table_info({table_name})").fetchall()
    return {row["name"] for row in rows}


def _rebuild_schema_if_legacy(db: sqlite3.Connection) -> None:
    # Legacy bootstrap had a different products/movements schema.
    products_columns = _table_columns(db, "products")
    if not products_columns:
        return

    expected_products = {"id", "sku", "name", "cost", "price", "min_stock"}
    if products_columns == expected_products:
        return

    db.executescript(
        """
        DROP TRIGGER IF EXISTS trg_movements_in_stock;
        DROP TRIGGER IF EXISTS trg_movements_out_validate;
        DROP TRIGGER IF EXISTS trg_movements_out_stock;
        DROP TRIGGER IF EXISTS trg_movements_transfer_in_stock;
        DROP TABLE IF EXISTS movements;
        DROP TABLE IF EXISTS stock;
        DROP TABLE IF EXISTS products;
        DROP TABLE IF EXISTS warehouses;
        DROP TABLE IF EXISTS users;
        """
    )


def _ensure_warehouse_columns(db: sqlite3.Connection) -> None:
    columns = _table_columns(db, "warehouses")
    if not columns:
        return

    if "place" not in columns:
        db.execute("ALTER TABLE warehouses ADD COLUMN place TEXT NOT NULL DEFAULT ''")
    if "sector" not in columns:
        db.execute("ALTER TABLE warehouses ADD COLUMN sector TEXT NOT NULL DEFAULT ''")
