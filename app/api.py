import sqlite3
from datetime import datetime

from flask import Blueprint, current_app, jsonify, request

from .db import get_db

api_bp = Blueprint("api", __name__, url_prefix="/api")


def _json_error(message: str, status_code: int):
    return jsonify({"error": message}), status_code


def _fetch_row_by_id(table: str, row_id: int):
    db = get_db()
    return db.execute(f"SELECT * FROM {table} WHERE id = ?", (row_id,)).fetchone()


@api_bp.get("/health")
def health_check():
    db = get_db()
    db.execute("SELECT 1")
    return jsonify({"status": "ok", "database": "connected"})


@api_bp.get("/version")
def version_info():
    return jsonify(
        {
            "name": "stock-pro",
            "version": current_app.config.get("VERSION", "0.0.0"),
        }
    )


@api_bp.get("/products")
def list_products():
    db = get_db()
    rows = db.execute(
        "SELECT id, sku, name, cost, price, min_stock FROM products ORDER BY id DESC"
    ).fetchall()
    return jsonify([dict(row) for row in rows])


@api_bp.post("/products")
def create_product():
    payload = request.get_json(silent=True) or {}

    sku = payload.get("sku")
    name = payload.get("name")
    cost = payload.get("cost", 0)
    price = payload.get("price", 0)
    min_stock = payload.get("min_stock", 0)

    if not sku or not name:
        return _json_error("'sku' and 'name' are required", 400)

    try:
        cost = float(cost)
        price = float(price)
        min_stock = int(min_stock)
        if cost < 0 or price < 0 or min_stock < 0:
            return _json_error("cost, price and min_stock must be >= 0", 400)
    except (TypeError, ValueError):
        return _json_error("invalid numeric values", 400)

    db = get_db()
    try:
        cursor = db.execute(
            "INSERT INTO products (sku, name, cost, price, min_stock) VALUES (?, ?, ?, ?, ?)",
            (sku, name, cost, price, min_stock),
        )
        db.commit()
    except sqlite3.IntegrityError as exc:
        return _json_error(str(exc), 409)

    created = _fetch_row_by_id("products", cursor.lastrowid)
    return jsonify(dict(created)), 201


@api_bp.put("/products/<int:product_id>")
def update_product(product_id: int):
    payload = request.get_json(silent=True) or {}
    allowed_fields = {"sku", "name", "cost", "price", "min_stock"}

    updates = {k: v for k, v in payload.items() if k in allowed_fields}
    if not updates:
        return _json_error("no valid fields to update", 400)

    if "cost" in updates or "price" in updates or "min_stock" in updates:
        try:
            if "cost" in updates:
                updates["cost"] = float(updates["cost"])
            if "price" in updates:
                updates["price"] = float(updates["price"])
            if "min_stock" in updates:
                updates["min_stock"] = int(updates["min_stock"])
        except (TypeError, ValueError):
            return _json_error("invalid numeric values", 400)

        if updates.get("cost", 0) < 0 or updates.get("price", 0) < 0 or updates.get("min_stock", 0) < 0:
            return _json_error("cost, price and min_stock must be >= 0", 400)

    db = get_db()
    existing = _fetch_row_by_id("products", product_id)
    if not existing:
        return _json_error("product not found", 404)

    set_clause = ", ".join([f"{field} = ?" for field in updates.keys()])
    values = list(updates.values()) + [product_id]

    try:
        db.execute(f"UPDATE products SET {set_clause} WHERE id = ?", values)
        db.commit()
    except sqlite3.IntegrityError as exc:
        return _json_error(str(exc), 409)

    updated = _fetch_row_by_id("products", product_id)
    return jsonify(dict(updated))


@api_bp.delete("/products/<int:product_id>")
def delete_product(product_id: int):
    db = get_db()

    existing = _fetch_row_by_id("products", product_id)
    if not existing:
        return _json_error("product not found", 404)

    try:
        db.execute("DELETE FROM products WHERE id = ?", (product_id,))
        db.commit()
    except sqlite3.IntegrityError:
        return _json_error("product has related stock or movements", 409)

    return jsonify({"deleted": True, "id": product_id})


@api_bp.get("/warehouses")
def list_warehouses():
    db = get_db()
    rows = db.execute("SELECT id, name, place, sector FROM warehouses ORDER BY id DESC").fetchall()
    return jsonify([dict(row) for row in rows])


@api_bp.post("/warehouses")
def create_warehouse():
    payload = request.get_json(silent=True) or {}
    name = payload.get("name")
    place = (payload.get("place") or "").strip()
    sector = (payload.get("sector") or "").strip()

    if not name:
        return _json_error("'name' is required", 400)

    db = get_db()
    try:
        cursor = db.execute(
            "INSERT INTO warehouses (name, place, sector) VALUES (?, ?, ?)",
            (name, place, sector),
        )
        db.commit()
    except sqlite3.IntegrityError as exc:
        return _json_error(str(exc), 409)

    created = _fetch_row_by_id("warehouses", cursor.lastrowid)
    return jsonify(dict(created)), 201


@api_bp.post("/movements")
def create_movement():
    payload = request.get_json(silent=True) or {}

    movement_type = payload.get("type")
    warehouse_from = payload.get("warehouse_from")
    warehouse_to = payload.get("warehouse_to")
    product_id = payload.get("product_id")
    qty = payload.get("qty")
    note = payload.get("note")

    if movement_type not in {"in", "out", "transfer"}:
        return _json_error("type must be one of: in, out, transfer", 400)

    try:
        product_id = int(product_id)
        qty = int(qty)
    except (TypeError, ValueError):
        return _json_error("product_id and qty must be integers", 400)

    if qty <= 0:
        return _json_error("qty must be > 0", 400)

    if movement_type == "in":
        if warehouse_to is None or warehouse_from is not None:
            return _json_error("'in' requires warehouse_to and no warehouse_from", 400)
    elif movement_type == "out":
        if warehouse_from is None or warehouse_to is not None:
            return _json_error("'out' requires warehouse_from and no warehouse_to", 400)
    else:
        if warehouse_from is None or warehouse_to is None:
            return _json_error("'transfer' requires warehouse_from and warehouse_to", 400)
        if int(warehouse_from) == int(warehouse_to):
            return _json_error("warehouse_from and warehouse_to must be different", 400)

    try:
        if warehouse_from is not None:
            warehouse_from = int(warehouse_from)
        if warehouse_to is not None:
            warehouse_to = int(warehouse_to)
    except (TypeError, ValueError):
        return _json_error("warehouse ids must be integers", 400)

    ts = payload.get("ts")
    if ts:
        try:
            datetime.fromisoformat(ts)
        except ValueError:
            return _json_error("ts must be ISO format datetime", 400)

    db = get_db()

    try:
        cursor = db.execute(
            """
            INSERT INTO movements (ts, type, warehouse_from, warehouse_to, product_id, qty, note)
            VALUES (COALESCE(?, CURRENT_TIMESTAMP), ?, ?, ?, ?, ?, ?)
            """,
            (ts, movement_type, warehouse_from, warehouse_to, product_id, qty, note),
        )
        db.commit()
    except sqlite3.IntegrityError as exc:
        if "insufficient stock" in str(exc).lower():
            return _json_error("Stock insuficiente en el depósito origen", 409)
        return _json_error(str(exc), 409)

    movement = _fetch_row_by_id("movements", cursor.lastrowid)
    return jsonify(dict(movement)), 201


@api_bp.get("/movements")
def list_movements():
    from_date = request.args.get("from")
    to_date = request.args.get("to")

    query = "SELECT id, ts, type, warehouse_from, warehouse_to, product_id, qty, note FROM movements"
    filters = []
    params = []

    if from_date:
        try:
            datetime.strptime(from_date, "%Y-%m-%d")
        except ValueError:
            return _json_error("from must be YYYY-MM-DD", 400)
        filters.append("date(ts) >= date(?)")
        params.append(from_date)

    if to_date:
        try:
            datetime.strptime(to_date, "%Y-%m-%d")
        except ValueError:
            return _json_error("to must be YYYY-MM-DD", 400)
        filters.append("date(ts) <= date(?)")
        params.append(to_date)

    if filters:
        query = f"{query} WHERE {' AND '.join(filters)}"

    query = f"{query} ORDER BY ts DESC, id DESC"

    db = get_db()
    rows = db.execute(query, params).fetchall()
    return jsonify([dict(row) for row in rows])


@api_bp.get("/stock")
def stock_summary():
    warehouse_id = request.args.get("warehouse_id")
    product_id = request.args.get("product_id")

    query = """
        SELECT
            s.warehouse_id,
            w.name AS warehouse_name,
            w.place AS warehouse_place,
            w.sector AS warehouse_sector,
            s.product_id,
            p.sku,
            p.name AS product_name,
            s.qty
        FROM stock s
        JOIN warehouses w ON w.id = s.warehouse_id
        JOIN products p ON p.id = s.product_id
    """

    filters = []
    params = []

    if warehouse_id is not None:
        try:
            warehouse_id = int(warehouse_id)
        except ValueError:
            return _json_error("warehouse_id must be integer", 400)
        filters.append("s.warehouse_id = ?")
        params.append(warehouse_id)

    if product_id is not None:
        try:
            product_id = int(product_id)
        except ValueError:
            return _json_error("product_id must be integer", 400)
        filters.append("s.product_id = ?")
        params.append(product_id)

    if filters:
        query = f"{query} WHERE {' AND '.join(filters)}"

    query = f"{query} ORDER BY w.name ASC, p.name ASC"

    db = get_db()
    rows = db.execute(query, params).fetchall()
    return jsonify([dict(row) for row in rows])
