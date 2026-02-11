const movementForm = document.getElementById("movement-form");
const movementSubmit = document.getElementById("movement-submit");
const movementType = document.getElementById("type");
const productSelect = document.getElementById("product_id");
const warehouseFromSelect = document.getElementById("warehouse_from");
const warehouseToSelect = document.getElementById("warehouse_to");
const warehouseFromWrap = document.getElementById("warehouse-from-wrap");
const warehouseToWrap = document.getElementById("warehouse-to-wrap");
const originStockHint = document.getElementById("origin-stock-hint");
const movementsBody = document.getElementById("movements-body");
const movementsMessage = document.getElementById("movements-message");
const filterFrom = document.getElementById("filter-from");
const filterTo = document.getElementById("filter-to");
const applyFilters = document.getElementById("apply-filters");
const clearFilters = document.getElementById("clear-filters");

let warehouses = [];
let products = [];
let stockRows = [];

function setMessage(text, isError = false) {
  movementsMessage.textContent = text;
  movementsMessage.className = `alert ${isError ? "error" : "success"}`;
  if (!text) {
    movementsMessage.className = "alert muted";
  }
}

function setOriginHint(text) {
  if (!originStockHint) {
    return;
  }
  originStockHint.textContent = text;
}

function setFormEnabled(enabled) {
  movementSubmit.disabled = !enabled;
  movementType.disabled = !enabled;
  productSelect.disabled = !enabled;
  warehouseFromSelect.disabled = !enabled;
  warehouseToSelect.disabled = !enabled;
}

function renderSelectOptions(select, items, labelFn) {
  select.innerHTML = "";
  for (const item of items) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = labelFn(item);
    select.appendChild(option);
  }
}

function updateMovementFieldVisibility() {
  const currentType = movementType.value;

  if (currentType === "in") {
    warehouseFromWrap.hidden = true;
    warehouseToWrap.hidden = false;
  } else if (currentType === "out") {
    warehouseFromWrap.hidden = false;
    warehouseToWrap.hidden = true;
  } else {
    warehouseFromWrap.hidden = false;
    warehouseToWrap.hidden = false;
  }

  updateOriginStockHint();
}

function findWarehouseName(id) {
  const warehouse = warehouses.find((item) => item.id === id);
  return warehouse ? warehouse.name : "-";
}

function findProductName(id) {
  const product = products.find((item) => item.id === id);
  return product ? `${product.sku} - ${product.name}` : `#${id}`;
}

function movementTypeLabel(type) {
  if (type === "in") return "Ingreso";
  if (type === "out") return "Egreso";
  return "Transferencia";
}

function formatTs(ts) {
  const parsed = new Date(ts);
  if (Number.isNaN(parsed.getTime())) {
    return ts;
  }
  return parsed.toLocaleString("es-AR");
}

function availableQty(warehouseId, productId) {
  const row = stockRows.find(
    (item) => item.warehouse_id === Number(warehouseId) && item.product_id === Number(productId)
  );
  return row ? Number(row.qty) : 0;
}

function updateOriginStockHint() {
  const type = movementType.value;
  const productId = Number(productSelect.value);
  const warehouseFrom = Number(warehouseFromSelect.value);

  if (!productId || (type !== "out" && type !== "transfer")) {
    setOriginHint("");
    return;
  }

  if (!warehouseFrom) {
    setOriginHint("Seleccioná un depósito origen para ver el stock disponible.");
    return;
  }

  const available = availableQty(warehouseFrom, productId);
  setOriginHint(`Stock disponible en origen: ${available} unidad(es).`);
}

function renderMovements(rows) {
  movementsBody.innerHTML = "";

  if (!rows.length) {
    movementsBody.innerHTML = '<tr><td colspan="7" class="muted">Sin movimientos.</td></tr>';
    return;
  }

  for (const row of rows) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${formatTs(row.ts)}</td>
      <td><span class="type-chip ${row.type}">${movementTypeLabel(row.type)}</span></td>
      <td>${findProductName(row.product_id)}</td>
      <td>${row.warehouse_from ? findWarehouseName(row.warehouse_from) : "-"}</td>
      <td>${row.warehouse_to ? findWarehouseName(row.warehouse_to) : "-"}</td>
      <td>${row.qty}</td>
      <td>${row.note || ""}</td>
    `;
    movementsBody.appendChild(tr);
  }
}

async function loadMovements() {
  const params = new URLSearchParams();

  if (filterFrom.value) {
    params.set("from", filterFrom.value);
  }
  if (filterTo.value) {
    params.set("to", filterTo.value);
  }

  const suffix = params.toString() ? `?${params.toString()}` : "";
  const rows = await apiGet(`/api/movements${suffix}`);
  renderMovements(rows);
}

async function loadCatalogs() {
  [warehouses, products, stockRows] = await Promise.all([
    apiGet("/api/warehouses"),
    apiGet("/api/products"),
    apiGet("/api/stock")
  ]);

  renderSelectOptions(warehouseFromSelect, warehouses, (w) => w.name);
  renderSelectOptions(warehouseToSelect, warehouses, (w) => w.name);
  renderSelectOptions(productSelect, products, (p) => `${p.sku} - ${p.name}`);

  const missingWarehouses = warehouses.length === 0;
  const missingProducts = products.length === 0;

  if (missingWarehouses || missingProducts) {
    const missing = [];
    if (missingWarehouses) missing.push("depósitos");
    if (missingProducts) missing.push("productos");
    setMessage(`Primero cargá ${missing.join(" y ")} para registrar movimientos.`, true);
    setFormEnabled(false);
    return;
  }

  setFormEnabled(true);
  updateOriginStockHint();
}

movementType.addEventListener("change", updateMovementFieldVisibility);
productSelect.addEventListener("change", updateOriginStockHint);
warehouseFromSelect.addEventListener("change", updateOriginStockHint);

movementForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!warehouses.length || !products.length) {
    setMessage("No hay datos base para registrar movimientos.", true);
    return;
  }

  const tsRaw = document.getElementById("ts").value.trim();

  const payload = {
    type: movementType.value,
    product_id: Number(productSelect.value),
    qty: Number(document.getElementById("qty").value),
    note: document.getElementById("note").value.trim() || null,
    ts: tsRaw ? new Date(tsRaw).toISOString().slice(0, 19) : null
  };

  if (payload.type === "in") {
    payload.warehouse_to = Number(warehouseToSelect.value);
  }

  if (payload.type === "out") {
    payload.warehouse_from = Number(warehouseFromSelect.value);
  }

  if (payload.type === "transfer") {
    payload.warehouse_from = Number(warehouseFromSelect.value);
    payload.warehouse_to = Number(warehouseToSelect.value);
  }

  if (payload.type === "out" || payload.type === "transfer") {
    const available = availableQty(payload.warehouse_from, payload.product_id);
    if (payload.qty > available) {
      setMessage(`Stock insuficiente en origen. Disponible: ${available} unidad(es).`, true);
      return;
    }
  }

  try {
    await apiPost("/api/movements", payload);
    setMessage("Movimiento registrado.");
    movementForm.reset();
    await loadCatalogs();
    updateMovementFieldVisibility();
    await loadMovements();
  } catch (error) {
    setMessage(error.message, true);
  }
});

applyFilters.addEventListener("click", async () => {
  try {
    await loadMovements();
    setMessage("Filtros aplicados.");
  } catch (error) {
    setMessage(error.message, true);
  }
});

clearFilters.addEventListener("click", async () => {
  filterFrom.value = "";
  filterTo.value = "";

  try {
    await loadMovements();
    setMessage("");
  } catch (error) {
    setMessage(error.message, true);
  }
});

window.addEventListener("DOMContentLoaded", async () => {
  updateMovementFieldVisibility();

  try {
    await loadCatalogs();
    await loadMovements();
    if (warehouses.length && products.length) {
      setMessage("");
    }
  } catch (error) {
    setMessage("No pudimos cargar los datos de movimientos. Reintentá en unos segundos.", true);
    console.error("[movements] init failed", error);
  }
});
