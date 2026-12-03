// Aba Produtos: lista, "vendi 1 na loja", cadastro rápido com grade e edição.
import { normalizeAssetUrl } from './demo-api.js';
import { $, esc, state, formatMoney, showToast, post, patch, slugify, skuFor, resizeImage } from './admin-core.js';

const SIZE_PRESETS = [
  { label: 'P M G GG', sizes: ['P', 'M', 'G', 'GG'] },
  { label: '36 a 48', sizes: ['36', '38', '40', '42', '44', '46', '48'] },
  { label: 'Infantil 1 a 16', sizes: Array.from({ length: 16 }, (_, i) => String(i + 1)) },
  { label: 'Único', sizes: ['U'] }
];
const LETTER_ORDER = ['PP', 'P', 'M', 'G', 'GG', 'XG', 'XGG', 'U'];

// ---------------------------------------------------------------- lista

function sizeRank(size) {
  const i = LETTER_ORDER.indexOf(String(size).toUpperCase());
  if (i >= 0) return [0, i];
  const n = Number(size);
  return Number.isNaN(n) ? [2, 0] : [1, n];
}

function sortSizes(list) {
  return [...list].sort((a, b) => {
    const [ga, na] = sizeRank(a);
    const [gb, nb] = sizeRank(b);
    return ga - gb || na - nb || String(a).localeCompare(String(b), 'pt-BR');
  });
}

function findVariant(variantId) {
  for (const prod of state.products) {
    const v = prod.variants.find((x) => x.id === variantId);
    if (v) return { prod, v };
  }
  return null;
}

function applyVariant(updated) {
  const found = findVariant(updated.id);
  if (!found) return;
  Object.assign(found.v, { ...updated, stock_qty: Number(updated.stock_qty), min_stock_qty: Number(updated.min_stock_qty ?? found.v.min_stock_qty) });
  found.prod.total_stock = found.prod.variants.filter((x) => x.active !== false).reduce((s, x) => s + x.stock_qty, 0);
  state.dashStale = true;
}

export async function adjustStock(variantId, delta, reason, notes) {
  const data = await post(`/api/admin/variants/${variantId}/stock`, { delta, reason, notes });
  applyVariant(data.variant);
  return data.variant;
}

async function sellOne(variantId) {
  const found = findVariant(variantId);
  if (!found) return;
  try {
    const data = await post(`/api/admin/variants/${variantId}/counter-sale`, { qty: 1 });
    applyVariant(data.variant);
    renderProducts();
    showToast(`Vendido: ${found.prod.name} (${found.v.size}, ${found.v.color_name}). Restam ${data.variant.stock_qty}.`, {
      actionLabel: 'Desfazer',
      onAction: async () => {
        try {
          await adjustStock(variantId, 1, 'ajuste_manual', 'desfazer venda balcão');
          renderProducts();
          showToast('Venda desfeita, a peça voltou ao estoque.');
        } catch (err) {
          showToast(err.message);
        }
      }
    });
  } catch (err) {
    showToast(err.message);
  }
}

function variantRowHtml(v) {
  const low = v.stock_qty <= v.min_stock_qty;
  return `
    <div class="variant-row ${low ? 'is-low' : ''}" data-vid="${esc(v.id)}">
      <div class="variant-top">
        <span class="variant-name"><span class="swatch" style="background:${esc(v.color_hex || '#8C5A3C')}"></span>${esc(v.size)} · ${esc(v.color_name)}</span>
        <span class="stepper">
          <button type="button" class="btn-mini" data-step="-1" aria-label="Tirar 1 do estoque" ${v.stock_qty <= 0 ? 'disabled' : ''}>-</button>
          <input type="number" inputmode="numeric" min="0" value="${v.stock_qty}" data-qty aria-label="Quantidade em estoque">
          <button type="button" class="btn-mini" data-step="1" aria-label="Pôr 1 no estoque">+</button>
        </span>
      </div>
      <button type="button" class="btn-sale" data-sell ${v.stock_qty <= 0 ? 'disabled' : ''}>vendi 1 na loja</button>
    </div>`;
}

export function renderProducts() {
  const term = ($('stockSearchInput').value || '').trim().toLowerCase();
  const list = state.products.filter((p) => {
    if (!term) return true;
    const hay = [p.name, p.brand, p.category, ...p.variants.map((v) => `${v.sku} ${v.color_name} ${v.size}`)].join(' ').toLowerCase();
    return hay.includes(term);
  });

  const container = $('productsStockList');
  if (!list.length) {
    container.innerHTML = '<p class="empty-state">Nenhuma peça encontrada.</p>';
    return;
  }

  container.innerHTML = list
    .map((p) => {
      const variants = p.variants.filter((v) => v.active !== false);
      return `
      <article class="product-stock-block ${p.active === false ? 'is-inactive' : ''}" data-pid="${esc(p.id)}">
        <div class="product-stock-head">
          <div class="product-stock-id">
            <img src="${esc(normalizeAssetUrl(p.image_url))}" alt="" class="product-stock-thumb" loading="lazy">
            <div>
              <h3 class="product-stock-title">${esc(p.name)}${p.active === false ? '<span class="pill-off">desativada</span>' : ''}</h3>
              <p class="muted-note">${esc(p.category)} · ${formatMoney(p.price_cents)} · ${p.total_stock} un.</p>
            </div>
          </div>
          <div class="inline-actions">
            <button type="button" class="btn-secondary" data-edit>Editar</button>
            <button type="button" class="btn-secondary" data-add-variant>+ Cor/tamanho</button>
            <button type="button" class="btn-secondary" data-copy-link="${esc(p.slug)}">Copiar link</button>
          </div>
        </div>
        <div class="variant-list">${variants.map(variantRowHtml).join('') || '<p class="muted-note">Sem variações. Toque em "+ Cor/tamanho".</p>'}</div>
      </article>`;
    })
    .join('');
}

async function onListClick(e) {
  const block = e.target.closest('[data-pid]');
  if (!block) return;
  const prod = state.products.find((p) => p.id === block.dataset.pid);
  if (!prod) return;

  if (e.target.closest('[data-edit]')) return openProductDialog(prod);
  if (e.target.closest('[data-add-variant]')) return openVariantDialog(prod);

  const copy = e.target.closest('[data-copy-link]');
  if (copy) {
    const baseHref = new URL('./', window.location.href).href.replace(/\/$/, '');
    const url = `${baseHref}/?peca=${encodeURIComponent(copy.dataset.copyLink)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Link da peça copiado.');
    } catch {
      showToast(url);
    }
    return;
  }

  const row = e.target.closest('[data-vid]');
  if (!row) return;
  const vid = row.dataset.vid;

  if (e.target.closest('[data-sell]')) {
    const btn = e.target.closest('[data-sell]');
    btn.disabled = true;
    return sellOne(vid);
  }

  const step = e.target.closest('[data-step]');
  if (step) {
    const delta = Number(step.dataset.step);
    step.disabled = true;
    try {
      await adjustStock(vid, delta, delta > 0 ? 'reposicao' : 'ajuste_manual', 'Ajuste rápido na grade');
    } catch (err) {
      showToast(err.message);
    }
    renderProducts();
  }
}

async function onListChange(e) {
  const input = e.target.closest('[data-qty]');
  if (!input) return;
  const row = input.closest('[data-vid]');
  const found = findVariant(row.dataset.vid);
  if (!found) return;
  const next = Math.floor(Number(input.value));
  const delta = next - found.v.stock_qty;
  if (Number.isNaN(next) || next < 0 || delta === 0) {
    renderProducts();
    return;
  }
  try {
    await adjustStock(found.v.id, delta, delta > 0 ? 'reposicao' : 'ajuste_manual', 'Quantidade definida na grade');
    showToast(`Estoque de ${found.v.size} ${found.v.color_name}: ${next} un.`);
  } catch (err) {
    showToast(err.message);
  }
  renderProducts();
}

// ---------------------------------------------------------------- formulário de peça

const pf = { mode: 'new', product: null, photos: [], sizes: [], colors: [], qty: {} };

function photoSrc(p) {
  return p.dataUrl || normalizeAssetUrl(p.url);
}

function renderPhotos() {
  $('pfPhotos').innerHTML = pf.photos
    .map(
      (p, i) => `
      <div class="photo-item">
        <img src="${esc(photoSrc(p))}" alt="Foto ${i + 1}">
        ${i === 0 ? '<span class="photo-tag">capa</span>' : ''}
        <button type="button" class="photo-rm" data-rm-photo="${i}" aria-label="Remover foto ${i + 1}">remover</button>
      </div>`
    )
    .join('');
}

async function addPhotos(files) {
  const list = Array.from(files || []);
  for (const file of list) {
    try {
      const dataUrl = await resizeImage(file);
      pf.photos.push({ dataUrl });
      renderPhotos();
    } catch (err) {
      showError(err.message);
    }
  }
}

function showError(msg) {
  const el = $('pfError');
  el.textContent = msg;
  el.hidden = !msg;
}

function renderSizeChips() {
  $('pfSizePresets').innerHTML = SIZE_PRESETS.map((pr, i) => {
    const all = pr.sizes.every((s) => pf.sizes.includes(s));
    return `<button type="button" class="chip ${all ? 'is-active' : ''}" data-preset="${i}">${esc(pr.label)}</button>`;
  }).join('');
  $('pfSizes').innerHTML = pf.sizes
    .map((s) => `<span class="chip chip-static">${esc(s)}<button type="button" class="chip-x" data-rm-size="${esc(s)}" aria-label="Tirar tamanho ${esc(s)}">&times;</button></span>`)
    .join('');
}

function renderColorChips() {
  $('pfColors').innerHTML = pf.colors
    .map(
      (c) =>
        `<span class="chip chip-static"><span class="swatch" style="background:${esc(c.hex)}"></span>${esc(c.name)}<button type="button" class="chip-x" data-rm-color="${esc(c.name)}" aria-label="Tirar cor ${esc(c.name)}">&times;</button></span>`
    )
    .join('');
}

function renderMatrix() {
  const wrap = $('pfMatrix');
  if (!pf.sizes.length) {
    wrap.innerHTML = '<p class="muted-note" style="padding:0.75rem">Escolha ao menos um tamanho para preencher as quantidades. Se não adicionar cor, a peça fica com a cor "Única".</p>';
    return;
  }
  wrap.innerHTML = matrixTable(pf.colors.length ? pf.colors : [{ name: 'Única', hex: '#8C5A3C' }]);
}

function matrixTable(colors) {
  return `<table class="matrix"><thead><tr><th>Tam.</th>${colors
    .map((c) => `<th><span class="swatch" style="background:${esc(c.hex)};display:inline-block;vertical-align:middle"></span> ${esc(c.name)}</th>`)
    .join('')}</tr></thead><tbody>${pf.sizes
    .map(
      (s) =>
        `<tr><td>${esc(s)}</td>${colors
          .map((c) => `<td><input type="number" inputmode="numeric" min="0" value="${pf.qty[`${s}|${c.name}`] ?? 0}" data-cell="${esc(s)}|${esc(c.name)}" aria-label="Quantidade ${esc(s)} ${esc(c.name)}"></td>`)
          .join('')}</tr>`
    )
    .join('')}</tbody></table>`;
}

function renderGrade() {
  renderSizeChips();
  renderColorChips();
  renderMatrix();
}

function addSize(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s || pf.sizes.includes(s)) return;
  pf.sizes = sortSizes([...pf.sizes, s]);
}

function parsePrice(inputEl) {
  return Number(String(inputEl.value).replace(/\D/g, '') || 0);
}

function maskPrice() {
  const el = $('pfPrice');
  const cents = parsePrice(el);
  el.value = cents ? formatMoney(cents) : '';
}

function openProductDialog(product = null) {
  const edit = Boolean(product);
  pf.mode = edit ? 'edit' : 'new';
  pf.product = product;
  pf.sizes = [];
  pf.colors = [];
  pf.qty = {};
  pf.photos = edit ? [product.image_url, ...(product.images || [])].filter(Boolean).map((url) => ({ url })) : [];

  $('productDialogTitle').textContent = edit ? 'Editar peça' : 'Nova peça';
  $('pfName').value = edit ? product.name : '';
  $('pfCategory').value = edit ? product.category : 'Feminino';
  $('pfPrice').value = edit ? formatMoney(product.price_cents) : '';
  $('pfWeight').value = edit ? product.weight_g || 300 : 300;
  $('pfBrand').value = edit ? product.brand : 'Cléo Seleção';
  $('pfDesc').value = edit ? product.description || '' : '';
  $('pfGradeSection').hidden = edit;
  $('pfSaveBtn').textContent = edit ? 'Salvar alterações' : 'Salvar peça';
  const off = $('pfDeactivateBtn');
  off.hidden = !edit;
  off.textContent = edit && product.active === false ? 'Reativar peça' : 'Desativar peça';
  showError('');
  renderPhotos();
  renderGrade();
  $('productDialog').showModal();
  $('productDialog').scrollTop = 0;
}

async function uploadPending(slug) {
  const urls = [];
  let n = 0;
  const total = pf.photos.filter((p) => p.dataUrl).length;
  for (const photo of pf.photos) {
    if (!photo.dataUrl) {
      urls.push(photo.url);
      continue;
    }
    n += 1;
    $('pfSaveBtn').textContent = `Enviando foto ${n} de ${total}...`;
    const data = await post('/api/admin/upload-image', { slug, dataUrl: photo.dataUrl });
    urls.push(data.image_url);
  }
  return urls;
}

async function saveProduct(e) {
  e.preventDefault();
  showError('');
  const name = $('pfName').value.trim();
  const priceCents = parsePrice($('pfPrice'));
  const weight = Math.round(Number($('pfWeight').value || 300));
  if (!name) return showError('Escreva o nome da peça.');
  if (priceCents <= 0) return showError('Informe o preço.');
  if (!(weight > 0)) return showError('Informe o peso em gramas.');
  if (!pf.photos.length) return showError('Adicione ao menos uma foto.');

  const edit = pf.mode === 'edit';
  if (!edit && !pf.sizes.length) return showError('Escolha ao menos um tamanho.');

  const btn = $('pfSaveBtn');
  btn.disabled = true;
  const idleLabel = edit ? 'Salvar alterações' : 'Salvar peça';
  try {
    const slug = edit ? pf.product.slug : `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`;
    const urls = await uploadPending(slug);
    const common = {
      name,
      brand: $('pfBrand').value.trim() || 'Cléo Modas',
      category: $('pfCategory').value,
      description: $('pfDesc').value.trim(),
      price_cents: priceCents,
      weight_g: weight,
      image_url: urls[0],
      images: urls.slice(1)
    };

    if (edit) {
      const data = await patch(`/api/admin/products/${pf.product.id}`, common);
      mergeProduct(data.product);
      showToast('Peça atualizada.');
    } else {
      const colors = pf.colors.length ? pf.colors : [{ name: 'Única', hex: '#8C5A3C' }];
      const used = new Set();
      const variants = [];
      for (const color of colors) {
        for (const size of pf.sizes) {
          let sku = skuFor(slug, color.name, size);
          while (used.has(sku)) sku += '-2';
          used.add(sku);
          variants.push({
            sku,
            color_name: color.name,
            color_hex: color.hex,
            size,
            stock_qty: Math.max(0, Math.floor(Number(pf.qty[`${size}|${color.name}`] || 0))),
            min_stock_qty: 2
          });
        }
      }
      const data = await post('/api/admin/products', { ...common, slug, featured: true, variants });
      state.products.unshift(data.product);
      showToast(`Peça cadastrada com ${variants.length} variação(ões).`);
    }
    state.dashStale = true;
    $('productDialog').close();
    renderProducts();
  } catch (err) {
    showError(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = idleLabel;
  }
}

function mergeProduct(updated) {
  const i = state.products.findIndex((p) => p.id === updated.id);
  if (i >= 0) state.products[i] = { ...updated, image_url: updated.image_url };
}

async function toggleActive() {
  const prod = pf.product;
  if (!prod) return;
  const turnOn = prod.active === false;
  if (!turnOn && !window.confirm(`Desativar "${prod.name}"? Ela some da loja, mas o estoque continua guardado.`)) return;
  try {
    const data = await patch(`/api/admin/products/${prod.id}`, { active: turnOn });
    mergeProduct(data.product);
    $('productDialog').close();
    renderProducts();
    showToast(turnOn ? 'Peça reativada na loja.' : 'Peça desativada.');
  } catch (err) {
    showError(err.message);
  }
}

// ---------------------------------------------------------------- nova cor/tamanho em peça existente

function openVariantDialog(prod) {
  $('nvProductId').value = prod.id;
  $('nvProductLabel').textContent = `Peça: ${prod.name}`;
  $('nvError').hidden = true;
  $('nvSize').value = '';
  $('nvQty').value = 1;
  const colors = new Map();
  for (const v of prod.variants) if (!colors.has(v.color_name)) colors.set(v.color_name, v.color_hex);
  $('nvColorList').innerHTML = [...colors.keys()].map((c) => `<option value="${esc(c)}"></option>`).join('');
  $('nvColorName').value = '';
  $('nvColorHex').value = '#8C5A3C';
  $('variantDialog').dataset.colors = JSON.stringify([...colors.entries()]);
  $('variantDialog').showModal();
}

async function saveVariant(e) {
  e.preventDefault();
  const err = $('nvError');
  err.hidden = true;
  const prod = state.products.find((p) => p.id === $('nvProductId').value);
  if (!prod) return;
  const size = $('nvSize').value.trim().toUpperCase();
  const color = $('nvColorName').value.trim();
  if (!size || !color) {
    err.textContent = 'Informe tamanho e cor.';
    err.hidden = false;
    return;
  }
  const existing = new Set(prod.variants.map((v) => v.sku));
  let sku = skuFor(prod.slug, color, size);
  while (existing.has(sku)) sku += '-2';
  try {
    const data = await post(`/api/admin/products/${prod.id}/variants`, {
      sku,
      color_name: color,
      color_hex: $('nvColorHex').value,
      size,
      stock_qty: Math.max(0, Math.floor(Number($('nvQty').value || 0))),
      min_stock_qty: 2
    });
    const v = { ...data.variant, stock_qty: Number(data.variant.stock_qty), min_stock_qty: Number(data.variant.min_stock_qty ?? 2) };
    prod.variants.push(v);
    prod.total_stock = prod.variants.filter((x) => x.active !== false).reduce((s, x) => s + x.stock_qty, 0);
    state.dashStale = true;
    $('variantDialog').close();
    renderProducts();
    showToast('Cor/tamanho adicionado.');
  } catch (e2) {
    err.textContent = e2.message;
    err.hidden = false;
  }
}

// ---------------------------------------------------------------- eventos

export function initProducts() {
  $('stockSearchInput').addEventListener('input', renderProducts);
  const list = $('productsStockList');
  list.addEventListener('click', onListClick);
  list.addEventListener('change', onListChange);

  $('openNewProductBtn').addEventListener('click', () => openProductDialog(null));
  $('closeProductBtn').addEventListener('click', () => $('productDialog').close());
  $('productForm').addEventListener('submit', saveProduct);
  $('pfDeactivateBtn').addEventListener('click', toggleActive);
  $('pfPrice').addEventListener('input', maskPrice);

  $('pfCameraBtn').addEventListener('click', () => $('pfCameraInput').click());
  $('pfGalleryBtn').addEventListener('click', () => $('pfGalleryInput').click());
  for (const id of ['pfCameraInput', 'pfGalleryInput']) {
    $(id).addEventListener('change', async (e) => {
      await addPhotos(e.target.files);
      e.target.value = '';
    });
  }
  $('pfPhotos').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm-photo]');
    if (!rm) return;
    pf.photos.splice(Number(rm.dataset.rmPhoto), 1);
    renderPhotos();
  });

  $('pfSizePresets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]');
    if (!b) return;
    const preset = SIZE_PRESETS[Number(b.dataset.preset)];
    const all = preset.sizes.every((s) => pf.sizes.includes(s));
    pf.sizes = all ? pf.sizes.filter((s) => !preset.sizes.includes(s)) : sortSizes([...new Set([...pf.sizes, ...preset.sizes])]);
    renderGrade();
  });
  $('pfSizes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm-size]');
    if (!b) return;
    pf.sizes = pf.sizes.filter((s) => s !== b.dataset.rmSize);
    renderGrade();
  });
  const addCustomSize = () => {
    addSize($('pfSizeCustom').value);
    $('pfSizeCustom').value = '';
    renderGrade();
  };
  $('pfSizeAddBtn').addEventListener('click', addCustomSize);
  $('pfSizeCustom').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addCustomSize();
    }
  });

  const addColor = () => {
    const name = $('pfColorName').value.trim();
    if (!name) return;
    if (!pf.colors.some((c) => c.name.toLowerCase() === name.toLowerCase())) pf.colors.push({ name, hex: $('pfColorHex').value });
    $('pfColorName').value = '';
    renderGrade();
  };
  $('pfColorAddBtn').addEventListener('click', addColor);
  $('pfColorName').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addColor();
    }
  });
  $('pfColors').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm-color]');
    if (!b) return;
    pf.colors = pf.colors.filter((c) => c.name !== b.dataset.rmColor);
    renderGrade();
  });
  $('pfMatrix').addEventListener('input', (e) => {
    const cell = e.target.closest('[data-cell]');
    if (cell) pf.qty[cell.dataset.cell] = Number(cell.value || 0);
  });

  $('closeVariantBtn').addEventListener('click', () => $('variantDialog').close());
  $('variantForm').addEventListener('submit', saveVariant);
  $('nvColorName').addEventListener('input', () => {
    const known = JSON.parse($('variantDialog').dataset.colors || '[]').find(([n]) => n.toLowerCase() === $('nvColorName').value.trim().toLowerCase());
    if (known) $('nvColorHex').value = known[1] || '#8C5A3C';
  });
}
