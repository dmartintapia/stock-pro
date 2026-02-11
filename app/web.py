from flask import Blueprint, redirect, render_template, url_for

web_bp = Blueprint("web", __name__)


@web_bp.get("/")
def index():
    return redirect(url_for("web.dashboard"))


@web_bp.get("/dashboard")
def dashboard():
    return render_template("dashboard.html", page_title="Dashboard")


@web_bp.get("/login")
def login():
    return render_template("login.html", page_title="Login")


@web_bp.get("/products")
def products():
    return render_template("products.html", page_title="Productos")


@web_bp.get("/warehouses")
def warehouses():
    return render_template("warehouses.html", page_title="Depósitos")


@web_bp.get("/movements")
def movements():
    return render_template("movements.html", page_title="Movimientos")


@web_bp.get("/calendar-countdown")
def calendar_countdown():
    return render_template("calendar_countdown.html", page_title="Proxima Reunion")
