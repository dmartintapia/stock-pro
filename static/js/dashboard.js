function formatNumber(value) {
  return new Intl.NumberFormat("es-AR").format(value);
}

function createDomRefs() {
  return {
    statProducts: document.getElementById("stat-products"),
    statWarehouses: document.getElementById("stat-warehouses"),
    statMovements: document.getElementById("stat-movements"),
    statUnits: document.getElementById("stat-units"),
    statLow: document.getElementById("stat-low"),
    lowStockBody: document.getElementById("low-stock-body"),
    dashboardMessage: document.getElementById("dashboard-message"),
    stockHealthPill: document.getElementById("stock-health-pill")
  };
}

function hasRequiredRefs(refs) {
  const required = [
    "statProducts",
    "statWarehouses",
    "statMovements",
    "statUnits",
    "statLow",
    "lowStockBody",
    "dashboardMessage",
    "stockHealthPill"
  ];

  const missing = required.filter((key) => !refs[key]);
  if (missing.length) {
    console.warn("[dashboard] Missing DOM refs:", missing.join(", "));
    return false;
  }
  return true;
}

function setText(el, value) {
  if (!el) {
    return;
  }
  el.textContent = value;
}

function renderEmptyLowStock(refs, message) {
  setText(refs.dashboardMessage, message);
  refs.stockHealthPill.className = "pill success";
  refs.stockHealthPill.textContent = "Saludable";
  refs.lowStockBody.innerHTML = '<tr><td colspan="5" class="muted empty-state-row">Sin alertas de stock bajo</td></tr>';
}

function renderLowStockRows(products, stockRows, refs) {
  const totalsByProduct = {};
  for (const row of stockRows) {
    totalsByProduct[row.product_id] = (totalsByProduct[row.product_id] || 0) + row.qty;
  }

  const lowStock = products
    .map((product) => ({
      ...product,
      total_qty: totalsByProduct[product.id] || 0
    }))
    .filter((product) => product.total_qty < product.min_stock)
    .sort((a, b) => a.total_qty - b.total_qty);

  setText(refs.statLow, formatNumber(lowStock.length));
  refs.lowStockBody.innerHTML = "";

  if (!lowStock.length) {
    renderEmptyLowStock(refs, "Sin alertas de stock bajo.");
    return;
  }

  refs.stockHealthPill.className = "pill warning";
  refs.stockHealthPill.textContent = "Con alertas";
  refs.dashboardMessage.textContent = `Hay ${lowStock.length} producto(s) por debajo del mínimo.`;

  for (const product of lowStock) {
    const deficit = product.min_stock - product.total_qty;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${product.sku}</td>
      <td>${product.name}</td>
      <td>${formatNumber(product.total_qty)}</td>
      <td>${formatNumber(product.min_stock)}</td>
      <td>${formatNumber(deficit)}</td>
    `;
    refs.lowStockBody.appendChild(tr);
  }
}

function setFriendlyEmptyState(warehouses, movements, refs) {
  if (!warehouses.length) {
    refs.dashboardMessage.textContent = "Todavía no hay depósitos. Creá uno en Depósitos para comenzar.";
    refs.stockHealthPill.className = "pill neutral";
    refs.stockHealthPill.textContent = "Configuracion";
    refs.lowStockBody.innerHTML =
      '<tr><td colspan="5" class="muted empty-state-row">Sin alertas de stock bajo</td></tr>';
    return true;
  }

  if (!movements.length) {
    refs.dashboardMessage.textContent = "Todavía no hay movimientos. Registrá el primero para empezar.";
    refs.stockHealthPill.className = "pill neutral";
    refs.stockHealthPill.textContent = "Sin actividad";
    refs.lowStockBody.innerHTML =
      '<tr><td colspan="5" class="muted empty-state-row">Sin alertas de stock bajo</td></tr>';
    return true;
  }

  return false;
}

async function loadDashboard() {
  const refs = createDomRefs();
  if (!hasRequiredRefs(refs)) {
    return;
  }

  try {
    const [products, warehouses, movements, stockRows] = await Promise.all([
      apiGet("/api/products"),
      apiGet("/api/warehouses"),
      apiGet("/api/movements"),
      apiGet("/api/stock")
    ]);

    setText(refs.statProducts, formatNumber(products.length));
    setText(refs.statWarehouses, formatNumber(warehouses.length));
    setText(refs.statMovements, formatNumber(movements.length));

    const totalUnits = stockRows.reduce((acc, row) => acc + row.qty, 0);
    setText(refs.statUnits, formatNumber(totalUnits));

    const handledByEmptyState = setFriendlyEmptyState(warehouses, movements, refs);
    if (!handledByEmptyState) {
      renderLowStockRows(products, stockRows, refs);
    }
  } catch (error) {
    console.error("[dashboard] Failed to load data", error);
    refs.dashboardMessage.textContent = "No pudimos cargar el dashboard ahora. Reintenta en unos segundos.";
    refs.stockHealthPill.className = "pill neutral";
    refs.stockHealthPill.textContent = "Sin datos";
    refs.lowStockBody.innerHTML =
      '<tr><td colspan="5" class="muted empty-state-row">Sin alertas de stock bajo</td></tr>';
  }
}

window.addEventListener("DOMContentLoaded", () => {
  loadDashboard();
});
