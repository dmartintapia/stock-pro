const productForm = document.getElementById("product-form");
const productIdInput = document.getElementById("product-id");
const skuInput = document.getElementById("sku");
const nameInput = document.getElementById("name");
const costInput = document.getElementById("cost");
const priceInput = document.getElementById("price");
const minStockInput = document.getElementById("min_stock");
const productsBody = document.getElementById("products-body");
const message = document.getElementById("products-message");
const formTitle = document.getElementById("product-form-title");
const submitButton = document.getElementById("product-submit");
const cancelButton = document.getElementById("product-cancel");
const productsSearch = document.getElementById("products-search");
const productsCount = document.getElementById("products-count");

let cachedProducts = [];
let cachedStockRows = [];

function setMessage(text, isError = false) {
  message.textContent = text;
  message.className = `alert ${isError ? "error" : "success"}`;
  if (!text) {
    message.className = "alert muted";
  }
}

function resetForm() {
  productIdInput.value = "";
  productForm.reset();
  costInput.value = "0";
  priceInput.value = "0";
  minStockInput.value = "0";
  formTitle.textContent = "Nuevo producto";
  submitButton.textContent = "Guardar";
  cancelButton.hidden = true;
}

function formatMoney(value) {
  return new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number(value));
}

function locationHtmlByProduct(productId) {
  const rows = cachedStockRows
    .filter((row) => row.product_id === productId && row.qty > 0)
    .sort((a, b) => b.qty - a.qty);

  if (!rows.length) {
    return '<span class="muted">Sin stock asignado</span>';
  }

  return rows
    .map((row) => {
      const place = row.warehouse_place ? ` - ${row.warehouse_place}` : "";
      const sector = row.warehouse_sector ? ` / ${row.warehouse_sector}` : "";
      return `<div class="location-line"><strong>${row.warehouse_name}</strong>${place}${sector} <span class="muted">(${row.qty} u)</span></div>`;
    })
    .join("");
}

function filteredProducts() {
  const term = productsSearch.value.trim().toLowerCase();
  if (!term) {
    return cachedProducts;
  }

  return cachedProducts.filter((product) => {
    return product.sku.toLowerCase().includes(term) || product.name.toLowerCase().includes(term);
  });
}

function renderProducts(products) {
  productsBody.innerHTML = "";
  productsCount.textContent = `${products.length} producto(s)`;

  if (!products.length) {
    productsBody.innerHTML = '<tr><td colspan="8" class="muted">No hay resultados.</td></tr>';
    return;
  }

  for (const product of products) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${product.id}</td>
      <td>${product.sku}</td>
      <td>${product.name}</td>
      <td>$${formatMoney(product.cost)}</td>
      <td>$${formatMoney(product.price)}</td>
      <td>${product.min_stock}</td>
      <td>${locationHtmlByProduct(product.id)}</td>
      <td>
        <button type="button" class="btn-soft" data-action="edit" data-id="${product.id}">Editar</button>
        <button type="button" class="btn-danger" data-action="delete" data-id="${product.id}">Eliminar</button>
      </td>
    `;
    productsBody.appendChild(tr);
  }
}

function renderCurrentList() {
  renderProducts(filteredProducts());
}

async function fetchProducts() {
  const [products, stockRows] = await Promise.all([apiGet("/api/products"), apiGet("/api/stock")]);
  cachedProducts = products;
  cachedStockRows = stockRows;
  renderCurrentList();
}

function startEdit(productId) {
  const product = cachedProducts.find((item) => item.id === productId);
  if (!product) {
    return;
  }

  productIdInput.value = String(product.id);
  skuInput.value = product.sku;
  nameInput.value = product.name;
  costInput.value = product.cost;
  priceInput.value = product.price;
  minStockInput.value = product.min_stock;

  formTitle.textContent = `Editar producto #${product.id}`;
  submitButton.textContent = "Actualizar";
  cancelButton.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function removeProduct(productId) {
  const confirmed = window.confirm("Se eliminará el producto. ¿Continuar?");
  if (!confirmed) {
    return;
  }

  try {
    await apiDelete(`/api/products/${productId}`);
    setMessage("Producto eliminado.");
    await fetchProducts();
    if (Number(productIdInput.value) === productId) {
      resetForm();
    }
  } catch (error) {
    setMessage(error.message, true);
  }
}

productsBody.addEventListener("click", async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLButtonElement)) {
    return;
  }

  const action = target.dataset.action;
  const id = Number(target.dataset.id);

  if (!id || !action) {
    return;
  }

  if (action === "edit") {
    startEdit(id);
  }

  if (action === "delete") {
    await removeProduct(id);
  }
});

productsSearch.addEventListener("input", renderCurrentList);

cancelButton.addEventListener("click", () => {
  resetForm();
  setMessage("");
});

productForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    sku: skuInput.value.trim(),
    name: nameInput.value.trim(),
    cost: Number(costInput.value),
    price: Number(priceInput.value),
    min_stock: Number(minStockInput.value)
  };

  try {
    const id = productIdInput.value;
    if (id) {
      await apiPut(`/api/products/${id}`, payload);
      setMessage("Producto actualizado.");
    } else {
      await apiPost("/api/products", payload);
      setMessage("Producto creado.");
    }

    resetForm();
    await fetchProducts();
  } catch (error) {
    setMessage(error.message, true);
  }
});

window.addEventListener("DOMContentLoaded", async () => {
  resetForm();
  try {
    await fetchProducts();
  } catch (error) {
    setMessage("No pudimos cargar el catálogo ahora. Reintentá en unos segundos.", true);
    console.error("[products] load failed", error);
  }
});
