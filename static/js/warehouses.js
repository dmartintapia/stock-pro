const warehouseForm = document.getElementById("warehouse-form");
const warehouseNameInput = document.getElementById("warehouse-name");
const warehousePlaceInput = document.getElementById("warehouse-place");
const warehouseSectorInput = document.getElementById("warehouse-sector");
const warehousesBody = document.getElementById("warehouses-body");
const warehousesMessage = document.getElementById("warehouses-message");
const warehousesCount = document.getElementById("warehouses-count");

function setMessage(text, isError = false) {
  warehousesMessage.textContent = text;
  warehousesMessage.className = `alert ${isError ? "error" : "success"}`;
  if (!text) {
    warehousesMessage.className = "alert muted";
  }
}

function renderWarehouses(rows) {
  warehousesBody.innerHTML = "";
  warehousesCount.textContent = `${rows.length} depósito(s)`;

  if (!rows.length) {
    warehousesBody.innerHTML = '<tr><td colspan="4" class="muted empty-state-row">Todavía no hay depósitos. Creá el primero para comenzar.</td></tr>';
    return;
  }

  for (const row of rows) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${row.id}</td>
      <td>${row.name}</td>
      <td>${row.place || "-"}</td>
      <td>${row.sector || "-"}</td>
    `;
    warehousesBody.appendChild(tr);
  }
}

async function loadWarehouses() {
  const rows = await apiGet("/api/warehouses");
  renderWarehouses(rows);
}

warehouseForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = warehouseNameInput.value.trim();
  const place = warehousePlaceInput.value.trim();
  const sector = warehouseSectorInput.value.trim();

  if (!name || !place || !sector) {
    setMessage("Completá nombre, lugar y sector del depósito.", true);
    return;
  }

  try {
    await apiPost("/api/warehouses", { name, place, sector });
    warehouseForm.reset();
    setMessage("Depósito creado.");
    await loadWarehouses();
  } catch (error) {
    setMessage(error.message, true);
  }
});

window.addEventListener("DOMContentLoaded", async () => {
  try {
    await loadWarehouses();
  } catch (error) {
    setMessage("No pudimos cargar los depósitos. Reintentá en unos segundos.", true);
    console.error("[warehouses] load failed", error);
  }
});
