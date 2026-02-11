import sqlite3
from pathlib import Path

import pytest

from app import create_app
from app.db import get_db


@pytest.fixture()
def app(tmp_path: Path):
    db_file = tmp_path / "test.db"
    app = create_app({"TESTING": True, "DATABASE": str(db_file)})
    return app


def test_health_endpoint(app):
    client = app.test_client()

    response = client.get("/api/health")
    payload = response.get_json()

    assert response.status_code == 200
    assert payload["status"] == "ok"
    assert payload["database"] == "connected"


def test_version_endpoint(app):
    client = app.test_client()

    response = client.get("/api/version")
    payload = response.get_json()

    assert response.status_code == 200
    assert payload["name"] == "stock-pro"
    assert payload["version"] == "0.1.0"


def test_core_tables_exist(app):
    expected_tables = {"users", "warehouses", "products", "stock", "movements"}

    with app.app_context():
        db = get_db()
        rows = db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        existing = {row["name"] for row in rows}

    assert expected_tables.issubset(existing)


def test_stock_updates_with_each_movement(app):
    with app.app_context():
        db = get_db()

        db.execute("INSERT INTO warehouses (name) VALUES (?)", ("Main",))
        db.execute("INSERT INTO warehouses (name) VALUES (?)", ("Secondary",))
        db.execute(
            "INSERT INTO products (sku, name, cost, price, min_stock) VALUES (?, ?, ?, ?, ?)",
            ("SKU-1", "Keyboard", 10.0, 15.0, 3),
        )
        db.commit()

        wh_main = db.execute("SELECT id FROM warehouses WHERE name = ?", ("Main",)).fetchone()["id"]
        wh_secondary = db.execute("SELECT id FROM warehouses WHERE name = ?", ("Secondary",)).fetchone()["id"]
        product_id = db.execute("SELECT id FROM products WHERE sku = ?", ("SKU-1",)).fetchone()["id"]

        db.execute(
            "INSERT INTO movements (type, warehouse_to, product_id, qty, note) VALUES (?, ?, ?, ?, ?)",
            ("in", wh_main, product_id, 10, "Initial load"),
        )

        main_qty = db.execute(
            "SELECT qty FROM stock WHERE warehouse_id = ? AND product_id = ?",
            (wh_main, product_id),
        ).fetchone()["qty"]
        assert main_qty == 10

        db.execute(
            "INSERT INTO movements (type, warehouse_from, warehouse_to, product_id, qty, note) VALUES (?, ?, ?, ?, ?, ?)",
            ("transfer", wh_main, wh_secondary, product_id, 4, "Send to branch"),
        )

        main_qty = db.execute(
            "SELECT qty FROM stock WHERE warehouse_id = ? AND product_id = ?",
            (wh_main, product_id),
        ).fetchone()["qty"]
        secondary_qty = db.execute(
            "SELECT qty FROM stock WHERE warehouse_id = ? AND product_id = ?",
            (wh_secondary, product_id),
        ).fetchone()["qty"]

        assert main_qty == 6
        assert secondary_qty == 4

        with pytest.raises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO movements (type, warehouse_from, product_id, qty, note) VALUES (?, ?, ?, ?, ?)",
                ("out", wh_secondary, product_id, 10, "Too much"),
            )


def test_products_crud_api(app):
    client = app.test_client()

    create = client.post(
        "/api/products",
        json={"sku": "SKU-9", "name": "Mouse", "cost": 5.5, "price": 9.9, "min_stock": 2},
    )
    assert create.status_code == 201
    created = create.get_json()
    product_id = created["id"]

    listed = client.get("/api/products")
    assert listed.status_code == 200
    products = listed.get_json()
    assert any(p["id"] == product_id and p["sku"] == "SKU-9" for p in products)

    updated = client.put(f"/api/products/{product_id}", json={"price": 10.5, "name": "Mouse Pro"})
    assert updated.status_code == 200
    updated_payload = updated.get_json()
    assert updated_payload["price"] == 10.5
    assert updated_payload["name"] == "Mouse Pro"

    deleted = client.delete(f"/api/products/{product_id}")
    assert deleted.status_code == 200
    assert deleted.get_json()["deleted"] is True


def test_warehouses_movements_and_stock_endpoints(app):
    client = app.test_client()

    wh1 = client.post("/api/warehouses", json={"name": "Main"})
    wh2 = client.post("/api/warehouses", json={"name": "Store"})
    assert wh1.status_code == 201
    assert wh2.status_code == 201

    wh1_id = wh1.get_json()["id"]
    wh2_id = wh2.get_json()["id"]

    wh_list = client.get("/api/warehouses")
    assert wh_list.status_code == 200
    assert len(wh_list.get_json()) == 2

    product = client.post(
        "/api/products",
        json={"sku": "SKU-10", "name": "Monitor", "cost": 40, "price": 70, "min_stock": 1},
    )
    assert product.status_code == 201
    product_id = product.get_json()["id"]

    m1 = client.post(
        "/api/movements",
        json={
            "ts": "2026-02-01T09:00:00",
            "type": "in",
            "warehouse_to": wh1_id,
            "product_id": product_id,
            "qty": 15,
            "note": "Initial",
        },
    )
    assert m1.status_code == 201

    m2 = client.post(
        "/api/movements",
        json={
            "ts": "2026-02-02T10:00:00",
            "type": "transfer",
            "warehouse_from": wh1_id,
            "warehouse_to": wh2_id,
            "product_id": product_id,
            "qty": 6,
            "note": "Transfer",
        },
    )
    assert m2.status_code == 201

    m3 = client.post(
        "/api/movements",
        json={
            "ts": "2026-02-03T11:00:00",
            "type": "out",
            "warehouse_from": wh2_id,
            "product_id": product_id,
            "qty": 2,
            "note": "Sale",
        },
    )
    assert m3.status_code == 201

    all_movements = client.get("/api/movements")
    assert all_movements.status_code == 200
    assert len(all_movements.get_json()) == 3

    filtered_movements = client.get("/api/movements?from=2026-02-02&to=2026-02-02")
    assert filtered_movements.status_code == 200
    filtered = filtered_movements.get_json()
    assert len(filtered) == 1
    assert filtered[0]["type"] == "transfer"

    stock_all = client.get("/api/stock")
    assert stock_all.status_code == 200
    rows = stock_all.get_json()
    assert len(rows) == 2

    stock_main = client.get(f"/api/stock?warehouse_id={wh1_id}")
    assert stock_main.status_code == 200
    assert stock_main.get_json()[0]["qty"] == 9

    stock_store = client.get(f"/api/stock?warehouse_id={wh2_id}&product_id={product_id}")
    assert stock_store.status_code == 200
    assert stock_store.get_json()[0]["qty"] == 4


def test_delete_product_with_movements_returns_conflict(app):
    client = app.test_client()

    wh = client.post("/api/warehouses", json={"name": "Main"})
    product = client.post(
        "/api/products",
        json={"sku": "SKU-20", "name": "Headset", "cost": 8, "price": 15, "min_stock": 1},
    )

    assert wh.status_code == 201
    assert product.status_code == 201

    wh_id = wh.get_json()["id"]
    product_id = product.get_json()["id"]

    movement = client.post(
        "/api/movements",
        json={"type": "in", "warehouse_to": wh_id, "product_id": product_id, "qty": 5},
    )
    assert movement.status_code == 201

    deleted = client.delete(f"/api/products/{product_id}")
    assert deleted.status_code == 409
