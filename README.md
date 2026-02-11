# stock-pro

Proyecto base con Flask + SQLite + HTML/CSS/JS vanilla (sin Node ni frameworks frontend).

## Estructura

- `app/`: backend Flask (blueprints API y web, DB y schema)
- `templates/`: vistas HTML
- `static/`: CSS y JS
- `data/app.db`: base SQLite

## Requisitos

- Python 3.11+
- pip

## Ejecutar en local (Windows PowerShell)

```powershell
cd stock-pro
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:FLASK_APP="app:create_app"
$env:FLASK_DEBUG="1"
flask run
```

App: `http://127.0.0.1:5000`

## Endpoints API

- `GET /api/health`
- `GET /api/version`
- `GET /api/products`
- `POST /api/products`
- `PUT /api/products/<id>`
- `DELETE /api/products/<id>`
- `GET /api/warehouses`
- `POST /api/warehouses`
- `POST /api/movements`
- `GET /api/movements?from=YYYY-MM-DD&to=YYYY-MM-DD`
- `GET /api/stock` (filtros opcionales: `warehouse_id`, `product_id`)

## Nota de stock

`stock` se actualiza con cada inserción en `movements` mediante triggers SQLite (`in`, `out`, `transfer`), y se bloquean salidas/transferencias con stock insuficiente.

## Docker

El contenedor usa `python:3.12-slim` y ejecuta Flask con `gunicorn`.

```powershell
docker compose up --build
```

La persistencia de SQLite queda garantizada montando:

- host: `./data`
- contenedor: `/app/data`

Esto mantiene `data/app.db` aunque recrees el contenedor.

## Tests

```powershell
pytest -q
```

## Vista Countdown de Google Calendar

Nueva vista web: `http://127.0.0.1:5000/calendar-countdown`

Para usarla:

1. Crea un proyecto en Google Cloud.
2. Habilita `Google Calendar API`.
3. Crea una `API key`.
4. Crea un `OAuth 2.0 Client ID` (tipo Web Application).
5. Agrega en `Authorized JavaScript origins` tu dominio local (por ejemplo: `http://127.0.0.1:5000`).
6. Pega `Client ID`, `API key` y `Calendar ID` (por defecto `primary`) en la pantalla.
