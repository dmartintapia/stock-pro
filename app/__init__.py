from pathlib import Path

from flask import Flask

from .api import api_bp
from .db import close_db, ensure_data_dir, init_db
from .web import web_bp

__version__ = "0.1.0"


def create_app(test_config: dict | None = None) -> Flask:
    base_dir = Path(__file__).resolve().parent.parent
    app = Flask(
        __name__,
        instance_relative_config=False,
        template_folder=str(base_dir / "templates"),
        static_folder=str(base_dir / "static"),
    )

    db_path = base_dir / "data" / "app.db"

    app.config.update(
        SECRET_KEY="dev-secret-change-me",
        DATABASE=str(db_path),
        VERSION=__version__,
    )

    if test_config:
        app.config.update(test_config)

    ensure_data_dir(app)
    with app.app_context():
        init_db()

    app.register_blueprint(api_bp)
    app.register_blueprint(web_bp)
    app.teardown_appcontext(close_db)

    return app
