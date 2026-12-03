import { apiRequest, normalizeAssetUrl } from './demo-api.js';

const state = {
  products: [],
  looks: [],
  config: { shipping_flat_cents: 1500, whatsapp_phone: '5511969300591', mercadopago_configured: false },
  category: 'Todos',
  search: '',
  sort: 'featured',
  drawerProduct: null,
  selectedColor: '',
  selectedSize: '',
  bag: loadBag(),
  deliveryType: 'entrega',
  form: { name: '', email: '', phone: '', cpf: '', cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' },
  shipping: { options: [], selectedId: null, status: 'idle', message: '', key: '' },
  payment: 'pix',
  runwayEl: null
};

const LOOK_BLUEPRINTS = [
  {
    name: 'Alfaiataria Casual',
    image: './assets/real/look-colete-marrom.jpg',
    items: [
      { slug: 'blusinha-colete-importado', pin: { left: '52%', top: '48%' } }
    ]
  },
  {
    name: 'Inverno Conforto',
    image: './assets/real/look-plush-preto.jpg',
    items: [
      { slug: 'conjunto-feminino-plush', pin: { left: '50%', top: '44%' } }
    ]
  },
  {
    name: 'Clássico Masculino',
    image: './assets/real/runway-look-masculino.jpg',
    items: [
      { slug: 'camiseta-polo-algodao', pin: { left: '50%', top: '34%' } },
      { slug: 'calca-sarja-bolso-faca', pin: { left: '52%', top: '72%' } }
    ]
  },
  {
    name: 'Wide Leg Urbana',
    image: './assets/real/look-wideleg-preta.jpg',
    items: [
      { slug: 'calca-moletom-wide-leg', pin: { left: '50%', top: '64%' } }
    ]
  },
  {
    name: 'Inverno Masculino',
    image: './assets/real/look-jaqueta-diametro.jpg',
    items: [
      { slug: 'jaqueta-masculina-diametro', pin: { left: '52%', top: '38%' } },
      { slug: 'camiseta-polo-algodao', pin: { left: '46%', top: '48%' } }
    ]
  },
  {
    name: 'Essencial Diário',
    image: './assets/real/look-polo-algodao.jpg',
    items: [
      { slug: 'camiseta-polo-algodao', pin: { left: '52%', top: '44%' } },
      { slug: 'calca-sarja-bolso-faca', pin: { left: '52%', top: '86%' } }
    ]
  }
];

function loadBag() {
  try {
    return JSON.parse(localStorage.getItem('cleo_modas_bag') || '[]');
  } catch {
    return [];
  }
}

function saveBag() {
  localStorage.setItem('cleo_modas_bag', JSON.stringify(state.bag));
  updateBagCounter();
}

function formatMoney(cents) {
  return (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function showToast(message) {
  const region = document.getElementById('toastRegion');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  region.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function updateBagCounter() {
  const total = state.bag.reduce((sum, item) => sum + item.qty, 0);
  const el = document.getElementById('bagCount');
  if (el) el.textContent = String(total);
}

function uniqueColors(variants) {
  const seen = new Map();
  for (const v of variants) {
    if (!seen.has(v.color_name)) seen.set(v.color_name, v.color_hex || '#8C5A3C');
  }
  return Array.from(seen.entries()).map(([name, hex]) => ({ name, hex }));
}

function markDecoded(img) {
  if (!img) return;
  const done = () => img.classList.add('is-decoded');
  if (img.complete && img.naturalWidth > 0) {
    done();
    return;
  }
  img.addEventListener('load', done, { once: true });
  img.addEventListener('error', done, { once: true });
}

function buildResolvedLooks() {
  const bySlug = new Map(state.products.map((p) => [p.slug, p]));
  state.looks = LOOK_BLUEPRINTS.map((bp, idx) => {
    const resolvedItems = bp.items
      .map((entry, itemIdx) => {
        const product = bySlug.get(entry.slug) || state.products[idx % Math.max(1, state.products.length)];
        if (!product) return null;
        return {
          product,
          num: itemIdx + 1,
          pin: entry.pin
        };
      })
      .filter(Boolean);
    const totalCents = resolvedItems.reduce((sum, it) => sum + Number(it.product.price_cents || 0), 0);
    return {
      index: idx,
      name: bp.name,
      image: bp.image,
      items: resolvedItems,
      totalCents
    };
  });
}

/* ============================================================
   CUSTOM ELEMENT <runway-section> FIEL AO OUTFIT CAROUSEL
   ============================================================ */
class RunwaySection extends HTMLElement {
  constructor() {
    super();
    this.index = 0;
    this.target = 0;
    this.cur = -1.15;
    this.vel = 0;
    this.still = false;
    this.playing = true;
    this.dragging = false;
    this.panelHover = false;
    this.zoomed = false;
    this.engaged = false;
    this.visible = true;
    this.rafId = null;
    this.lastTime = 0;
    this.autoTimer = null;
    this.looks = [];
    this.bodies = [];
    this.classicState = [];
    this.W = 800;
    this.H = 560;
    this.isPhone = false;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.pickedVariants = new Map();
    this.openPickers = new Set();
  }

  connectedCallback() {
    this.stage = this.querySelector('[data-rw-stage]');
    this.actorsWrap = this.querySelector('[data-rw-actors]');
    this.heroesWrap = this.querySelector('[data-rw-heroes]');
    this.ticksWrap = this.querySelector('[data-rw-ticks]');
    this.panelsWrap = this.querySelector('[data-rw-panels]');
    this.piecesLabel = this.querySelector('[data-rw-pieces]');
    this.liveRegion = this.querySelector('[data-rw-live]');
    this.cursorEl = this.querySelector('[data-rw-cursor]');
    this.prevBtn = this.querySelector('[data-rw-prev]');
    this.nextBtn = this.querySelector('[data-rw-next]');
    this.autoBtn = this.querySelector('[data-rw-auto]');
    this.lbEl = this.querySelector('[data-rw-lb]');
    this.lbStage = this.querySelector('[data-rw-lb-stage]');
    this.lbKicker = this.querySelector('[data-rw-lb-kicker]');
    this.lbTitle = this.querySelector('[data-rw-lb-title]');
    this.lbCloseBtn = this.querySelector('[data-rw-lb-close]');
    this.panelWrap = this.querySelector('[data-rw-panel-wrap]');

    this.bindControls();
  }

  setData(looks) {
    this.looks = looks;
    if (!this.looks.length) return;
    if (this.reducedMotion) this.cur = 0;
    this.buildDom();
    this.measure();
    this.setIndex(0, { silent: true });
    this.restartAutoplay();
    this.kick();
  }

  buildDom() {
    const n = this.looks.length;
    const copies = Math.ceil(8 / n);
    this.actorsWrap.innerHTML = '';
    this.heroesWrap.innerHTML = '';
    this.ticksWrap.innerHTML = '';
    this.panelsWrap.innerHTML = '';
    this.bodies = [];
    this.classicState = [];

    // 12 corpos no ring (6 originais + 6 clones para rotacao continua)
    for (let copy = 0; copy < copies; copy++) {
      for (let i = 0; i < n; i++) {
        const look = this.looks[i];
        const a = copy * n + i;
        const body = document.createElement('div');
        body.className = 'rw__model';
        body.dataset.rwModel = String(a);
        body.dataset.index = String(i);
        body.setAttribute('aria-hidden', 'true');
        body.innerHTML = `
          <span class="rw__shadow" aria-hidden="true"></span>
          <div class="rw__figure">
            <div class="rw__art">
              <img src="${look.image}" alt="${look.name}" draggable="false" loading="${copy === 0 ? 'eager' : 'lazy'}">
              <button type="button" class="rw__hit" data-rw-go="${i}" aria-label="Look ${i + 1}: ${look.name}" tabindex="-1"></button>
            </div>
          </div>
        `;
        const img = body.querySelector('img');
        markDecoded(img);
        body.querySelector('.rw__hit').addEventListener('click', () => {
          if (this.dragMoved) return;
          if (i === this.index) this.openLightbox();
          else this.go(i);
        });
        this.actorsWrap.appendChild(body);
        this.bodies.push({ el: body, lookIdx: i, w: 300, blur: -1 });
        this.classicState.push({ x: a + (this.reducedMotion ? 0 : 1.15), g: a + (this.reducedMotion ? 0 : 1.15), v: 0, trip: false, from: a });
      }
    }

    // Heroes frontais e Ticks
    for (let i = 0; i < n; i++) {
      const look = this.looks[i];
      const hero = document.createElement('div');
      hero.className = `rw__hero ${i === 0 ? 'is-on' : ''}`;
      hero.dataset.rwHero = String(i);
      hero.innerHTML = `
        <span class="rw__shadow" aria-hidden="true"></span>
        <div class="rw__figure">
          <div class="rw__art">
            <img src="${look.image}" alt="${look.name}" draggable="false">
            <button type="button" class="rw__zoom" data-rw-zoom aria-label="Ver look: ${look.name}" tabindex="${i === 0 ? '0' : '-1'}"></button>
          </div>
        </div>
      `;
      markDecoded(hero.querySelector('img'));
      hero.querySelector('[data-rw-zoom]').addEventListener('click', () => {
        if (!this.dragMoved) this.openLightbox();
      });
      this.heroesWrap.appendChild(hero);

      const tick = document.createElement('button');
      tick.type = 'button';
      tick.className = 'rw__tick';
      tick.dataset.rwTick = String(i);
      tick.setAttribute('aria-current', i === 0 ? 'true' : 'false');
      tick.setAttribute('aria-label', `Look ${i + 1}: ${look.name}`);
      tick.innerHTML = `
        <span class="rw__tick-bar"></span>
        <span class="rw__tick-label">0${i + 1}<span class="rw__tick-name">&nbsp;&nbsp;${look.name}</span></span>
      `;
      tick.addEventListener('click', () => this.go(i));
      this.ticksWrap.appendChild(tick);

      // Painel direito de cada look
      const panel = document.createElement('div');
      panel.className = 'rw__look-panel';
      panel.dataset.rwPanel = String(i);
      if (i !== 0) panel.hidden = true;
      this.panelsWrap.appendChild(panel);
      this.renderLookPanel(panel, look);
    }
  }

  renderLookPanel(panelEl, look) {
    const itemsHtml = look.items
      .map(({ product, num }) => {
        const key = `${look.index}-${product.id}`;
        const pickedId = this.pickedVariants.get(key) || (product.variants.find((v) => v.stock_qty > 0)?.id || product.variants[0]?.id);
        this.pickedVariants.set(key, pickedId);
        const pickedVar = product.variants.find((v) => v.id === pickedId) || product.variants[0];
        const isExpanded = this.openPickers.has(key);
        const inst = Math.round(product.price_cents / (product.installments || 4));
        const colors = uniqueColors(product.variants);
        const activeColor = pickedVar ? pickedVar.color_name : (colors[0]?.name || '');
        const sizesForColor = product.variants.filter((v) => v.color_name === activeColor);

        return `
          <li class="rw__item" data-rw-card="${num}">
            <div class="rw__item-main">
              <div class="rw__media" data-rw-detail="${product.id}">
                <img src="${product.image_url}" alt="${product.name}" loading="lazy">
                <span class="rw__num">${num}</span>
              </div>
              <div class="rw__info">
                <span class="rw__type">${product.brand} · ${product.category}</span>
                <button type="button" class="rw__name" data-rw-detail="${product.id}">${product.name}</button>
                <span class="rw__price">${formatMoney(product.price_cents)} · 4x ${formatMoney(inst)}</span>
                <span class="rw__stock-mini">${pickedVar ? `${pickedVar.color_name} ${pickedVar.size} (${pickedVar.stock_qty} un.)` : 'Indisponível'}</span>
              </div>
              <button type="button" class="rw__add" data-rw-toggle="${key}" aria-expanded="${isExpanded}" aria-label="Escolher tamanho de ${product.name}">
                ${isExpanded ? '−' : '+'}
              </button>
            </div>
            <div class="rw__picker" ${isExpanded ? '' : 'hidden'}>
              <div class="rw__picker-row">
                ${colors
                  .map((c) => `
                    <button type="button" class="rw__chip-btn ${c.name === activeColor ? 'is-selected' : ''}" data-rw-color="${key}" data-color="${c.name}">
                      <span class="swatch-dot" style="background-color:${c.hex}"></span>
                      <span>${c.name}</span>
                    </button>
                  `)
                  .join('')}
              </div>
              <div class="rw__picker-row">
                ${sizesForColor
                  .map((v) => `
                    <button type="button" class="rw__chip-btn ${v.id === pickedId ? 'is-selected' : ''}" data-rw-var="${key}" data-var-id="${v.id}" ${v.stock_qty <= 0 ? 'disabled' : ''}>
                      <span>${v.size} (${v.stock_qty})</span>
                    </button>
                  `)
                  .join('')}
              </div>
              <button type="button" class="rw__picker-confirm" data-rw-add-one="${key}">
                Adicionar peça à sacola
              </button>
            </div>
          </li>
        `;
      })
      .join('');

    const countLabel = look.items.length === 1 ? '1 peça' : `${look.items.length} peças`;
    panelEl.innerHTML = `
      <ul class="rw__items" role="list">${itemsHtml}</ul>
      <div class="rw__bundle">
        <div class="rw__bundle-row">
          <span class="rw__bundle-label">Look completo (${countLabel})</span>
          <span class="rw__bundle-total">${formatMoney(look.totalCents)}</span>
        </div>
        <button type="button" class="rw__bundle-cta" data-rw-add-look="${look.index}">
          <span>Adicionar look à sacola</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>
    `;

    panelEl.querySelectorAll('[data-rw-detail]').forEach((el) => {
      el.addEventListener('click', () => openProductDrawer(el.dataset.rwDetail));
    });

    panelEl.querySelectorAll('[data-rw-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.rwToggle;
        if (this.openPickers.has(k)) this.openPickers.delete(k);
        else this.openPickers.add(k);
        this.engaged = true;
        this.renderLookPanel(panelEl, look);
      });
    });

    panelEl.querySelectorAll('[data-rw-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.rwColor;
        const prodId = k.split('-').slice(1).join('-');
        const prod = state.products.find((p) => p.id === prodId);
        if (!prod) return;
        const firstVar = prod.variants.find((v) => v.color_name === btn.dataset.color && v.stock_qty > 0) ||
          prod.variants.find((v) => v.color_name === btn.dataset.color);
        if (firstVar) this.pickedVariants.set(k, firstVar.id);
        this.renderLookPanel(panelEl, look);
      });
    });

    panelEl.querySelectorAll('[data-rw-var]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.pickedVariants.set(btn.dataset.rwVar, btn.dataset.varId);
        this.renderLookPanel(panelEl, look);
      });
    });

    panelEl.querySelectorAll('[data-rw-add-one]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.rwAddOne;
        const prodId = k.split('-').slice(1).join('-');
        const prod = state.products.find((p) => p.id === prodId);
        const varId = this.pickedVariants.get(k);
        const variant = prod?.variants.find((v) => v.id === varId);
        if (prod && variant && variant.stock_qty > 0) {
          addVariantToBag(prod, variant);
        } else {
          showToast('Selecione um tamanho com estoque disponível.');
        }
      });
    });

    const addLookBtn = panelEl.querySelector('[data-rw-add-look]');
    if (addLookBtn) {
      addLookBtn.addEventListener('click', () => {
        let addedCount = 0;
        for (const { product } of look.items) {
          const key = `${look.index}-${product.id}`;
          const varId = this.pickedVariants.get(key);
          const variant = product.variants.find((v) => v.id === varId) || product.variants.find((v) => v.stock_qty > 0);
          if (variant && variant.stock_qty > 0) {
            if (addVariantToBag(product, variant, { silent: true })) addedCount += 1;
          }
        }
        if (addedCount > 0) {
          openBagDrawer();
          showToast(`${addedCount} peça(s) do look adicionadas à sacola.`);
        } else {
          showToast('Sem saldo disponível para as peças deste look.');
        }
      });
    }
  }

  measure() {
    this.isPhone = window.innerWidth <= 749;
    const header = document.querySelector('.shopify-section-group-header-group');
    const headerH = header ? header.getBoundingClientRect().height : 88;
    if (!this.isPhone && window.innerWidth >= 1100) {
      const frameH = Math.max(460, Math.round(window.innerHeight - headerH));
      this.style.setProperty('--rw-frame-h', `${frameH}px`);
    } else {
      this.style.removeProperty('--rw-frame-h');
    }

    const rect = this.stage.getBoundingClientRect();
    this.W = Math.max(300, rect.width);
    this.H = Math.max(260, rect.height);

    const fs = this.isPhone ? 1 : 1.08;
    this.style.setProperty('--rw-fs', String(fs));
    const modelH = this.isPhone
      ? Math.max(220, Math.round(this.H - 40))
      : Math.max(260, Math.round((this.H - 52) / fs));
    this.stage.style.setProperty('--rw-model-h', `${modelH}px`);
    this.stage.style.setProperty('--rw-hx', this.isPhone ? '30%' : '50%');
    this.stage.style.setProperty('--rw-hy', this.isPhone ? '22px' : '30px');

    for (const b of this.bodies) {
      b.w = b.el.offsetWidth || Math.round(modelH * 0.68);
    }
    this.renderAll();
  }

  bindControls() {
    this.prevBtn.addEventListener('click', () => this.prev());
    this.nextBtn.addEventListener('click', () => this.next());
    this.autoBtn.addEventListener('click', () => {
      this.playing = !this.playing;
      this.autoBtn.classList.toggle('is-playing', this.playing);
      this.autoBtn.setAttribute('aria-pressed', String(this.playing));
      this.restartAutoplay();
    });

    this.lbCloseBtn.addEventListener('click', () => this.closeLightbox());

    this.panelWrap.addEventListener('mouseenter', () => { this.panelHover = true; });
    this.panelWrap.addEventListener('mouseleave', () => { this.panelHover = false; });

    this.stage.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); this.next(); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); this.prev(); }
    });

    // Drag horizontal + cursor customizado + clique no centro abre Ver Look
    let startX = 0;
    let startTarget = 0;
    let capturedId = null;
    this.dragMoved = false;

    this.stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.dragging = true;
      this.dragMoved = false;
      capturedId = e.pointerId;
      startX = e.clientX;
      startTarget = this.cur;
    });

    this.stage.addEventListener('pointermove', (e) => {
      const rect = this.stage.getBoundingClientRect();
      if (this.cursorEl && e.pointerType === 'mouse') {
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        this.cursorEl.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
        this.cursorEl.classList.add('is-visible');
        const isView = Boolean(e.target.closest('[data-rw-zoom]') || Math.abs(e.clientX - rect.left - rect.width * 0.5) < rect.width * 0.14);
        this.cursorEl.classList.toggle('is-view', isView);
      }

      if (!this.dragging) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 6 && !this.dragMoved) {
        this.dragMoved = true;
        this.stage.classList.add('is-dragging');
        this.setStill(false);
        try {
          if (capturedId !== null) this.stage.setPointerCapture(capturedId);
        } catch {}
      }
      if (!this.dragMoved) return;
      const unit = this.isPhone ? Math.max(90, this.W * 0.5) : Math.max(120, this.W * 0.3);
      this.target = startTarget - dx / unit;
      this.cur = this.target;
      this.vel = 0;
      const snapped = ((Math.round(this.target) % this.looks.length) + this.looks.length) % this.looks.length;
      if (snapped !== this.index) this.setIndex(snapped);
      this.kick();
    });

    const endDrag = (e) => {
      if (!this.dragging) return;
      const wasMoved = this.dragMoved;
      this.dragging = false;
      this.stage.classList.remove('is-dragging');
      try {
        if (capturedId !== null && this.stage.hasPointerCapture(capturedId)) {
          this.stage.releasePointerCapture(capturedId);
        }
      } catch {}
      capturedId = null;

      if (wasMoved) {
        const snappedTarget = Math.round(this.target);
        this.moveTo(snappedTarget);
      } else if (e && e.target && e.target.closest('[data-rw-zoom]')) {
        this.openLightbox();
      }
    };

    this.stage.addEventListener('pointerup', endDrag);
    this.stage.addEventListener('pointercancel', endDrag);
    this.stage.addEventListener('pointerleave', () => {
      if (this.cursorEl) this.cursorEl.classList.remove('is-visible');
      if (this.dragging) endDrag();
    });

    window.addEventListener('resize', () => {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => this.measure(), 120);
    });

    if ('ResizeObserver' in window) {
      new ResizeObserver(() => this.measure()).observe(this.stage);
    }

    const io = new IntersectionObserver((entries) => {
      this.visible = entries[0]?.isIntersecting ?? true;
      if (this.visible) this.kick();
    });
    io.observe(this);
  }

  setStill(next) {
    if (this.still === next) return;
    this.still = next;
    this.classList.toggle('rw--still', next);
  }

  setIndex(i, { silent = false } = {}) {
    const n = this.looks.length;
    if (!n) return;
    this.index = ((i % n) + n) % n;

    if (!silent) {
      this.closeLightbox();
      this.stage.classList.remove('is-sweep');
      void this.stage.offsetWidth;
      if (!this.reducedMotion) this.stage.classList.add('is-sweep');
    }

    this.heroesWrap.querySelectorAll('.rw__hero').forEach((h, idx) => {
      const on = idx === this.index;
      h.classList.toggle('is-on', on);
      const zBtn = h.querySelector('[data-rw-zoom]');
      if (zBtn) zBtn.tabIndex = on ? 0 : -1;
    });

    this.ticksWrap.querySelectorAll('.rw__tick').forEach((t, idx) => {
      t.setAttribute('aria-current', idx === this.index ? 'true' : 'false');
      t.classList.toggle('is-past', idx < this.index);
    });

    this.panelsWrap.querySelectorAll('.rw__look-panel').forEach((p, idx) => {
      p.hidden = idx !== this.index;
    });

    const activeLook = this.looks[this.index];
    if (activeLook) {
      const count = activeLook.items.length;
      this.piecesLabel.textContent = count === 1 ? '1 peça' : `${count} peças`;
      if (!silent && this.liveRegion) {
        this.liveRegion.textContent = `Look ${this.index + 1}: ${activeLook.name}`;
      }
    }

    this.engaged = false;
    this.restartAutoplay();
  }

  restartAutoplay() {
    clearTimeout(this.autoTimer);
    this.ticksWrap.querySelectorAll('.rw__tick').forEach((t) => t.classList.remove('is-run'));
    if (!this.playing || this.reducedMotion) return;

    const currentTick = this.ticksWrap.querySelector(`[data-rw-tick="${this.index}"]`);
    if (currentTick) {
      void currentTick.offsetWidth;
      currentTick.classList.add('is-run');
    }

    this.autoTimer = setTimeout(() => {
      if (this.playing && this.visible && !this.dragging && !document.hidden && !this.panelHover && !this.zoomed && !this.engaged) {
        this.next();
      } else {
        this.restartAutoplay();
      }
    }, 5000);
  }

  moveTo(T) {
    this.target = T;
    this.setStill(false);
    this.setIndex(T);
    this.kick();
  }

  next() {
    this.moveTo(Math.round(this.target) + 1);
  }

  prev() {
    this.moveTo(Math.round(this.target) - 1);
  }

  go(i) {
    const n = this.looks.length;
    let d = ((i - this.index) % n + n) % n;
    if (d > n / 2) d -= n;
    this.moveTo(Math.round(this.target) + d);
  }

  openLightbox() {
    const look = this.looks[this.index];
    if (!look) return;
    this.zoomed = true;
    this.lbKicker.textContent = `0${this.index + 1} / 0${this.looks.length}`;
    this.lbTitle.textContent = look.name;
    this.lbStage.innerHTML = `
      <div class="rw__lb-figure">
        <img src="${look.image}" alt="${look.name}">
        ${look.items
          .map(
            (it) => `
          <button type="button" class="rw__pin" data-tip="${it.product.name} · ${formatMoney(it.product.price_cents)}" data-pin-num="${it.num}" style="left:${it.pin.left};top:${it.pin.top};" aria-label="${it.num}: ${it.product.name}">
            <span class="rw__pin-dot">${it.num}</span>
          </button>
        `
          )
          .join('')}
      </div>
    `;
    this.lbStage.querySelectorAll('.rw__pin').forEach((pin) => {
      pin.addEventListener('mouseenter', () => this.highlightPanelCard(pin.dataset.pinNum, true));
      pin.addEventListener('mouseleave', () => this.highlightPanelCard(pin.dataset.pinNum, false));
      pin.addEventListener('click', () => {
        this.highlightPanelCard(pin.dataset.pinNum, true);
        const activePanel = this.panelsWrap.querySelector(`[data-rw-panel="${this.index}"]`);
        const btn = activePanel?.querySelector(`[data-rw-card="${pin.dataset.pinNum}"] .rw__add`);
        if (btn && btn.getAttribute('aria-expanded') !== 'true') btn.click();
      });
    });
    this.lbEl.hidden = false;
  }

  closeLightbox() {
    if (!this.zoomed) return;
    this.zoomed = false;
    this.lbEl.hidden = true;
    this.highlightPanelCard(null, false);
  }

  highlightPanelCard(num, hot) {
    const activePanel = this.panelsWrap.querySelector(`[data-rw-panel="${this.index}"]`);
    if (!activePanel) return;
    activePanel.querySelectorAll('.rw__item').forEach((row) => {
      const match = num && row.dataset.rwCard === String(num);
      row.classList.toggle('is-hot', Boolean(hot && match));
    });
  }

  kick() {
    if (this.rafId || !this.visible) return;
    this.lastTime = 0;
    this.rafId = requestAnimationFrame((ts) => this.tick(ts));
  }

  tick(ts) {
    this.rafId = null;
    if (!this.visible) return;

    const dt = this.lastTime ? Math.min(0.034, (ts - this.lastTime) / 1000) : 1 / 60;
    this.lastTime = ts;

    let moving = this.dragging;
    const K = 95;
    const C = 2 * Math.sqrt(K);

    if (!this.isPhone) {
      if (!this.dragging) {
        const sub = dt / 3;
        for (let s = 0; s < 3; s++) {
          const acc = -K * (this.cur - this.target) - C * this.vel;
          this.vel += acc * sub;
          this.cur += this.vel * sub;
        }
        if (Math.abs(this.cur - this.target) <= 0.0005 && Math.abs(this.vel) <= 0.0005) {
          this.cur = this.target;
          this.vel = 0;
        } else {
          moving = true;
        }
      }
      this.setStill(!moving);
      this.renderRing();
    } else {
      // Modo classic diagonal no mobile
      const N = this.bodies.length;
      const tau = this.dragging ? 0.016 : 0.08;
      const sub = dt / 3;
      for (let a = 0; a < N; a++) {
        const st = this.classicState[a];
        const goal = (((a - this.target) % N) + N) % N;
        st.g += (goal - st.g) * (1 - Math.exp(-dt / tau));
        for (let s = 0; s < 3; s++) {
          const acc = -K * (st.x - st.g) - C * st.v;
          st.v += acc * sub;
          st.x += st.v * sub;
        }
        if (Math.abs(st.x - goal) > 0.002 || Math.abs(st.v) > 0.002) {
          moving = true;
        } else {
          st.x = goal;
          st.v = 0;
        }
      }
      this.setStill(!moving);
      this.renderClassic();
    }

    if (moving) {
      this.rafId = requestAnimationFrame((nextTs) => this.tick(nextTs));
    } else {
      this.renderAll();
    }
  }

  renderAll() {
    if (!this.bodies.length) return;
    if (!this.isPhone) this.renderRing();
    else this.renderClassic();
  }

  put(b, x, bottom, scale, opacity, blur, z) {
    const halfW = (b.w * scale) / 2;
    if (x + halfW < -4 || x - halfW > this.W + 4) opacity = 0;

    const el = b.el;
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${(-bottom).toFixed(1)}px, 0) translateX(-50%) scale(${scale.toFixed(4)})`;
    el.style.opacity = opacity.toFixed(3);
    el.style.zIndex = String(z);
    el.style.visibility = opacity < 0.01 ? 'hidden' : 'visible';
    el.style.pointerEvents = opacity < 0.5 ? 'none' : 'auto';

    const br = Math.round(blur * 10) / 10;
    if (br !== b.blur) {
      b.blur = br;
      el.style.filter = br <= 0.05 ? '' : `blur(${br}px)`;
    }
  }

  renderRing() {
    const N = this.bodies.length;
    const W = this.W;
    const H = this.H;
    const cx = 0.5 * W;
    const R = 0.62 * W;
    const P = 1.65 * W;
    const floor = H - 30;
    const horizon = 0.36 * H;
    const fs = 1.08;
    const step = (Math.PI * 2) / N;

    for (let a = 0; a < N; a++) {
      const b = this.bodies[a];
      let phi = ((a - this.cur) * step) % (Math.PI * 2);
      if (phi > Math.PI) phi -= Math.PI * 2;
      if (phi <= -Math.PI) phi += Math.PI * 2;

      const z = R * (1 - Math.cos(phi));
      const persp = P / (P + z);
      const sl = Math.abs(phi) / step;
      const scale = persp * (1 + (fs - 1) * Math.max(0, Math.min(1, 1 - sl)));
      const x = cx + R * Math.sin(phi) * persp;
      const feet = horizon + (floor - horizon) * persp;
      const bottom = H - feet;
      const blur = sl <= 1 ? 1.6 * sl : Math.min(1.6 + (sl - 1) * 1.8, 6.0);
      let opacity = Math.max(0, Math.min(1, (Math.cos(phi) + 0.55) / 0.3));
      if (this.still && sl < 0.02) opacity = 0;

      const hit = b.el.querySelector('.rw__hit');
      if (hit) hit.tabIndex = !this.still || (sl > 0.02 && sl <= 2) ? 0 : -1;

      this.put(b, x, bottom, scale, opacity, blur, Math.round(scale * 1000));
    }
  }

  renderClassic() {
    const N = this.bodies.length;
    const W = this.W;
    const ax = 0.3;
    const ay = 22;
    const sx = 0.32;
    const sy = 22;
    const sr = 0.76;

    for (let a = 0; a < N; a++) {
      const b = this.bodies[a];
      const k = this.classicState[a].x;
      const x = W * (ax + sx * k);
      const bottom = ay + sy * k;
      const scale = Math.pow(sr, k);
      let opacity = k <= 3 ? 1 - 0.13 * k : Math.max(0, 0.61 * (4 - k));
      if (this.still && k < 0.02) opacity = 0;
      const blur = Math.min(0.9 * k, 3.0);
      this.put(b, x, bottom, scale, opacity, blur, 1000 - Math.round(10 * k));
    }
  }
}

customElements.define('runway-section', RunwaySection);

/* ============================================================
   INICIALIZACAO DA LOJA + CATALOGO + SACOLA + CHECKOUT
   ============================================================ */
async function fetchStoreData() {
  const [cfgRes, prodRes] = await Promise.all([
    apiRequest('/api/config/status'),
    apiRequest('/api/products')
  ]);
  if (cfgRes.ok) state.config = await cfgRes.json();
  if (!prodRes.ok) {
    showToast('Não foi possível carregar o catálogo.');
    return;
  }
  const data = await prodRes.json();
  state.products = (data.products || []).map((p) => ({
    ...p,
    image_url: normalizeAssetUrl(p.image_url)
  }));
  buildResolvedLooks();

  const runway = document.querySelector('runway-section');
  if (runway) {
    state.runwayEl = runway;
    runway.setData(state.looks);
  }
  renderCatalog();
}

function getFilteredProducts() {
  const term = state.search.trim().toLowerCase();
  const filtered = state.products
    .filter((p) => (state.category === 'Todos' ? true : p.category === state.category))
    .filter((p) => {
      if (!term) return true;
      const text = [p.name, p.brand, p.category, ...p.variants.map((v) => `${v.color_name} ${v.size} ${v.sku}`)]
        .join(' ')
        .toLowerCase();
      return text.includes(term);
    });

  return filtered.sort((a, b) => {
    if (state.sort === 'price-asc') return a.price_cents - b.price_cents;
    if (state.sort === 'price-desc') return b.price_cents - a.price_cents;
    if (state.sort === 'stock-desc') return b.total_stock - a.total_stock;
    return Number(b.featured) - Number(a.featured);
  });
}

function renderCatalog() {
  const grid = document.getElementById('catalogGrid');
  const list = getFilteredProducts();

  if (list.length === 0) {
    grid.innerHTML = '<p>Nenhuma peça encontrada com esse filtro no estoque atual.</p>';
    return;
  }

  grid.innerHTML = list
    .map((p) => {
      const colors = uniqueColors(p.variants);
      const installmentCents = Math.round(p.price_cents / (p.installments || 4));
      const stockText = p.total_stock > 0 ? `${p.total_stock} em estoque` : 'Esgotado';
      return `
        <article class="product-card">
          <div class="product-media" data-open-id="${p.id}">
            <img src="${p.image_url}" alt="${p.name}" loading="lazy">
          </div>
          <div class="product-info">
            <p class="product-brand-line">${p.category} · ${p.brand}</p>
            <button type="button" class="product-title-btn" data-open-id="${p.id}">${p.name}</button>
            <p class="product-price-line">${formatMoney(p.price_cents)}</p>
            <p class="product-installment-line">até ${p.installments || 4}x de ${formatMoney(installmentCents)} sem juros</p>
            <div class="product-footer-row">
              <div class="swatch-row" aria-label="Cores disponíveis">
                ${colors
                  .slice(0, 6)
                  .map((c) => `<span class="swatch-dot" title="${c.name}" style="background-color:${c.hex}"></span>`)
                  .join('')}
              </div>
              <p class="stock-summary">${stockText}</p>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-open-id]').forEach((el) => {
    el.addEventListener('click', () => openProductDrawer(el.dataset.openId));
  });
}

function openProductDrawer(productIdOrSlug) {
  const prod = state.products.find((p) => p.id === productIdOrSlug || p.slug === productIdOrSlug);
  if (!prod) return;

  state.drawerProduct = prod;
  const availableVariant = prod.variants.find((v) => v.stock_qty > 0) || prod.variants[0];
  state.selectedColor = availableVariant ? availableVariant.color_name : '';
  state.selectedSize = availableVariant ? availableVariant.size : '';

  renderProductDrawer();
  document.getElementById('productBackdrop').hidden = false;
  const drawer = document.getElementById('productDrawer');
  drawer.classList.add('is-open');
  drawer.setAttribute('aria-hidden', 'false');
}

function closeProductDrawer() {
  document.getElementById('productBackdrop').hidden = true;
  const drawer = document.getElementById('productDrawer');
  drawer.classList.remove('is-open');
  drawer.setAttribute('aria-hidden', 'true');
}

function renderProductDrawer() {
  const prod = state.drawerProduct;
  if (!prod) return;

  const colors = uniqueColors(prod.variants);
  const sizesForColor = prod.variants.filter((v) => v.color_name === state.selectedColor);
  if (sizesForColor.length > 0 && !sizesForColor.some((v) => v.size === state.selectedSize)) {
    const firstWithStock = sizesForColor.find((v) => v.stock_qty > 0) || sizesForColor[0];
    state.selectedSize = firstWithStock.size;
  }

  const chosen = prod.variants.find(
    (v) => v.color_name === state.selectedColor && v.size === state.selectedSize
  );

  const installmentCents = Math.round(prod.price_cents / (prod.installments || 4));
  const waMsg = encodeURIComponent(
    `Olá Cléo Modas! Vi no site a peça ${prod.name} (${state.selectedColor}, tamanho ${state.selectedSize}) e gostaria de tirar uma dúvida.`
  );
  const waUrl = `https://api.whatsapp.com/send?phone=${state.config.whatsapp_phone}&text=${waMsg}`;

  const body = document.getElementById('productDrawerBody');
  body.innerHTML = `
    <img src="${prod.image_url}" alt="${prod.name}" class="drawer-product-img">
    <div class="drawer-meta-row">
      <span>${prod.category} · ${prod.brand}</span>
      <span>${chosen ? chosen.sku : ''}</span>
    </div>
    <h2 id="drawerProductTitle">${prod.name}</h2>
    <p class="drawer-price">${formatMoney(prod.price_cents)}</p>
    <p class="product-installment-line">em até ${prod.installments || 4}x de ${formatMoney(installmentCents)} sem juros</p>
    <p class="drawer-desc">${prod.description || ''}</p>

    <div class="variant-group">
      <span class="variant-label">Cor: ${state.selectedColor}</span>
      <div class="option-grid">
        ${colors
          .map((c) => {
            const hasStock = prod.variants.some((v) => v.color_name === c.name && v.stock_qty > 0);
            const selected = c.name === state.selectedColor;
            return `
              <button type="button" class="option-radio ${selected ? 'is-selected' : ''} ${!hasStock ? 'is-disabled' : ''}" data-pick-color="${c.name}">
                <span class="swatch-dot" style="background-color:${c.hex}"></span>
                <span>${c.name}</span>
              </button>
            `;
          })
          .join('')}
      </div>
    </div>

    <div class="variant-group">
      <span class="variant-label">Tamanho e disponibilidade</span>
      <div class="option-grid">
        ${sizesForColor
          .map((v) => {
            const selected = v.size === state.selectedSize;
            const disabled = v.stock_qty <= 0;
            return `
              <button type="button" class="option-radio ${selected ? 'is-selected' : ''} ${disabled ? 'is-disabled' : ''}" data-pick-size="${v.size}" ${disabled ? 'disabled' : ''}>
                <span>${v.size}</span>
                <span>(${v.stock_qty > 0 ? `${v.stock_qty} un.` : 'esgotado'})</span>
              </button>
            `;
          })
          .join('')}
      </div>
    </div>

    <div class="drawer-actions">
      <button type="button" class="btn-primary" id="addToBagBtn" ${!chosen || chosen.stock_qty <= 0 ? 'disabled' : ''}>
        ${chosen && chosen.stock_qty > 0 ? 'Adicionar à sacola' : 'Tamanho indisponível'}
      </button>
      <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn-secondary">Tirar dúvida no WhatsApp</a>
    </div>

    <p class="drawer-trust-note">Retirada grátis na loja física (Av. Álvaro Guimarães, 611, Planalto, SBC) ou envio rápido.</p>
  `;

  body.querySelectorAll('[data-pick-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedColor = btn.dataset.pickColor;
      renderProductDrawer();
    });
  });

  body.querySelectorAll('[data-pick-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedSize = btn.dataset.pickSize;
      renderProductDrawer();
    });
  });

  const addBtn = document.getElementById('addToBagBtn');
  if (addBtn && chosen && chosen.stock_qty > 0) {
    addBtn.addEventListener('click', () => addVariantToBag(prod, chosen));
  }
}

function addVariantToBag(prod, variant, { silent = false } = {}) {
  const existing = state.bag.find((i) => i.variant_id === variant.id);
  const currentQty = existing ? existing.qty : 0;
  if (currentQty + 1 > variant.stock_qty) {
    if (!silent) showToast(`Limite disponível atingido (${variant.stock_qty} un.).`);
    return false;
  }

  if (existing) {
    existing.qty += 1;
    existing.max_stock = variant.stock_qty;
  } else {
    state.bag.push({
      product_id: prod.id,
      variant_id: variant.id,
      product_name: prod.name,
      image_url: prod.image_url,
      sku: variant.sku,
      color_name: variant.color_name,
      size: variant.size,
      price_cents: prod.price_cents,
      qty: 1,
      max_stock: variant.stock_qty
    });
  }

  saveBag();
  if (!silent) {
    closeProductDrawer();
    openBagDrawer();
    showToast('Peça adicionada à sacola.');
  }
  return true;
}

function openBagDrawer() {
  renderBagDrawer();
  document.getElementById('bagBackdrop').hidden = false;
  const drawer = document.getElementById('bagDrawer');
  drawer.classList.add('is-open');
  drawer.setAttribute('aria-hidden', 'false');
}

function closeBagDrawer() {
  document.getElementById('bagBackdrop').hidden = true;
  const drawer = document.getElementById('bagDrawer');
  drawer.classList.remove('is-open');
  drawer.setAttribute('aria-hidden', 'true');
}

/* ---------- Checkout: utilidades ---------- */
const PIX_DISCOUNT_RATE = 0.05;

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const onlyDigits = (v) => String(v || '').replace(/\D/g, '');

function maskPhone(v) {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function maskCpf(v) {
  const d = onlyDigits(v).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4');
}

function maskCep(v) {
  const d = onlyDigits(v).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

function isValidCpf(value) {
  const d = onlyDigits(value);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const len of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const dv = ((sum * 10) % 11) % 10;
    if (dv !== Number(d[len])) return false;
  }
  return true;
}

const MASKS = { phone: maskPhone, cpf: maskCpf, cep: maskCep };

const FIELD_RULES = {
  name: (v) => (v.trim().split(/\s+/).filter(Boolean).length >= 2 ? '' : 'Informe seu nome e sobrenome.'),
  email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : 'Informe um e-mail válido, como nome@email.com.'),
  phone: (v) => {
    const d = onlyDigits(v);
    return d.length >= 10 && d.length <= 11 && Number(d.slice(0, 2)) >= 11 ? '' : 'Informe o WhatsApp com DDD, como (11) 99999-9999.';
  },
  cpf: (v) => (isValidCpf(v) ? '' : 'CPF inválido. Confira os 11 números.'),
  cep: (v) => (onlyDigits(v).length === 8 ? '' : 'Informe o CEP com 8 números.'),
  rua: (v) => (v.trim() ? '' : 'Informe a rua.'),
  numero: (v) => (v.trim() ? '' : 'Informe o número (ou S/N).'),
  bairro: (v) => (v.trim() ? '' : 'Informe o bairro.'),
  cidade: (v) => (v.trim() ? '' : 'Informe a cidade.'),
  uf: (v) => (/^[A-Za-z]{2}$/.test(v.trim()) ? '' : 'Informe o estado com 2 letras.')
};

const bagSubtotal = () => state.bag.reduce((sum, item) => sum + item.price_cents * item.qty, 0);

function selectedShippingOption() {
  return state.shipping.options.find((o) => o.service_id === state.shipping.selectedId) || null;
}

function computeTotals() {
  const subtotal = bagSubtotal();
  const shipping = state.deliveryType === 'entrega' ? selectedShippingOption()?.price_cents ?? null : 0;
  const discount = state.payment === 'pix' ? Math.round(subtotal * PIX_DISCOUNT_RATE) : 0;
  const total = subtotal + (shipping || 0) - discount;
  return { subtotal, shipping, discount, total };
}

function setFieldError(name, message) {
  const input = document.querySelector(`#checkoutForm [name="${name}"]`);
  const slot = document.querySelector(`#checkoutForm [data-error-for="${name}"]`);
  if (slot) slot.textContent = message;
  if (input) input.setAttribute('aria-invalid', message ? 'true' : 'false');
}

function validateField(name) {
  const rule = FIELD_RULES[name];
  if (!rule) return true;
  const message = rule(state.form[name] || '');
  setFieldError(name, message);
  return !message;
}

function fieldHtml({ name, label, type = 'text', inputmode = '', autocomplete = '', placeholder = '', extra = '' }) {
  return `
    <div class="field-group">
      <label for="f-${name}">${label}</label>
      <input id="f-${name}" name="${name}" type="${type}" ${inputmode ? `inputmode="${inputmode}"` : ''} ${autocomplete ? `autocomplete="${autocomplete}"` : ''} placeholder="${placeholder}" value="${esc(state.form[name])}" ${extra}>
      <p class="field-error" data-error-for="${name}" role="alert"></p>
    </div>`;
}

/* ---------- Checkout: renderização ---------- */
function renderBagDrawer() {
  const body = document.getElementById('bagBody');
  if (state.bag.length === 0) {
    body.innerHTML = `
      <p>Sua sacola está vazia. Escolha suas peças nos looks ou no catálogo.</p>
      <button type="button" class="btn-primary" id="bagKeepShopping">Continuar navegando</button>
    `;
    document.getElementById('bagKeepShopping').addEventListener('click', closeBagDrawer);
    return;
  }

  const entrega = state.deliveryType === 'entrega';

  body.innerHTML = `
    <div class="bag-list">
      ${state.bag
        .map(
          (item) => `
          <div class="bag-item">
            <img src="${esc(item.image_url)}" alt="${esc(item.product_name)}">
            <div>
              <p class="bag-item-title">${esc(item.product_name)}</p>
              <p class="bag-item-meta">${esc(item.color_name)} · Tam ${esc(item.size)} · ${formatMoney(item.price_cents)}</p>
              <div class="bag-item-controls">
                <div class="qty-stepper">
                  <button type="button" data-qty-dec="${esc(item.variant_id)}" aria-label="Diminuir">-</button>
                  <span>${item.qty}</span>
                  <button type="button" data-qty-inc="${esc(item.variant_id)}" aria-label="Aumentar">+</button>
                </div>
                <button type="button" class="remove-btn" data-remove-var="${esc(item.variant_id)}">Remover</button>
              </div>
            </div>
          </div>
        `
        )
        .join('')}
    </div>

    <form class="checkout-form" id="checkoutForm" novalidate>
      <fieldset class="co-section">
        <legend class="co-legend">Seus dados</legend>
        ${fieldHtml({ name: 'name', label: 'Nome completo', autocomplete: 'name', placeholder: 'Seu nome completo' })}
        ${fieldHtml({ name: 'email', label: 'E-mail', type: 'email', autocomplete: 'email', placeholder: 'voce@exemplo.com' })}
        ${fieldHtml({ name: 'phone', label: 'WhatsApp', type: 'tel', inputmode: 'numeric', autocomplete: 'tel-national', placeholder: '(11) 99999-9999', extra: 'data-mask="phone"' })}
        ${fieldHtml({ name: 'cpf', label: 'CPF', inputmode: 'numeric', autocomplete: 'off', placeholder: '000.000.000-00', extra: 'data-mask="cpf"' })}
      </fieldset>

      <fieldset class="co-section">
        <legend class="co-legend">Como prefere receber?</legend>
        <div class="delivery-toggle co-toggle">
          <button type="button" class="delivery-option ${entrega ? 'is-active' : ''}" data-delivery="entrega" aria-pressed="${entrega}">Correios (PAC ou SEDEX)</button>
          <button type="button" class="delivery-option ${!entrega ? 'is-active' : ''}" data-delivery="retirada" aria-pressed="${!entrega}">Retirar na loja (grátis)</button>
        </div>
        ${
          entrega
            ? `
          <div class="co-address">
            ${fieldHtml({ name: 'cep', label: 'CEP', inputmode: 'numeric', autocomplete: 'postal-code', placeholder: '00000-000', extra: 'data-mask="cep"' })}
            <p class="cep-status" id="cepStatus" aria-live="polite"></p>
            ${fieldHtml({ name: 'rua', label: 'Rua', autocomplete: 'address-line1' })}
            <div class="co-row">
              ${fieldHtml({ name: 'numero', label: 'Número', inputmode: 'numeric', autocomplete: 'off' })}
              ${fieldHtml({ name: 'complemento', label: 'Complemento (opcional)', autocomplete: 'address-line2' })}
            </div>
            ${fieldHtml({ name: 'bairro', label: 'Bairro', autocomplete: 'address-level3' })}
            <div class="co-row co-row--city">
              ${fieldHtml({ name: 'cidade', label: 'Cidade', autocomplete: 'address-level2' })}
              ${fieldHtml({ name: 'uf', label: 'UF', autocomplete: 'address-level1', extra: 'maxlength="2"' })}
            </div>
            <div class="co-shipping" id="shippingOptions" aria-live="polite"></div>
          </div>`
            : `<p class="co-note">Retire na Av. Álvaro Guimarães, 611, Planalto, São Bernardo do Campo. Avisamos pelo WhatsApp quando estiver pronto.</p>`
        }
      </fieldset>

      <fieldset class="co-section">
        <legend class="co-legend">Forma de pagamento</legend>
        <div class="co-choices" id="paymentOptions"></div>
      </fieldset>

      <div class="bag-totals" id="checkoutSummary" aria-live="polite"></div>

      <p class="form-error" id="checkoutError" role="alert"></p>
      <button type="submit" class="btn-primary btn-block" id="submitCheckoutBtn">Ir para o pagamento</button>
      <p class="co-note co-note--center">Você paga no ambiente seguro do Mercado Pago. A peça fica reservada por 30 minutos.</p>
    </form>
  `;

  body.querySelectorAll('[data-qty-dec]').forEach((btn) => {
    btn.addEventListener('click', () => changeBagQty(btn.dataset.qtyDec, -1));
  });
  body.querySelectorAll('[data-qty-inc]').forEach((btn) => {
    btn.addEventListener('click', () => changeBagQty(btn.dataset.qtyInc, 1));
  });
  body.querySelectorAll('[data-remove-var]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.bag = state.bag.filter((i) => i.variant_id !== btn.dataset.removeVar);
      saveBag();
      renderBagDrawer();
      if (state.deliveryType === 'entrega') requestShippingQuote();
    });
  });
  body.querySelectorAll('[data-delivery]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.deliveryType === btn.dataset.delivery) return;
      state.deliveryType = btn.dataset.delivery;
      renderBagDrawer();
    });
  });

  const form = document.getElementById('checkoutForm');
  form.querySelectorAll('input[name]').forEach((input) => {
    input.addEventListener('input', () => onCheckoutInput(input));
    input.addEventListener('blur', () => {
      if (input.name !== 'complemento') validateField(input.name);
    });
  });
  form.addEventListener('submit', handleCheckoutSubmit);

  renderShippingOptions();
  renderCheckoutSummary();
  if (entrega && onlyDigits(state.form.cep).length === 8) requestShippingQuote();
}

function onCheckoutInput(input) {
  const name = input.name;
  if (MASKS[name]) input.value = MASKS[name](input.value);
  if (name === 'uf') input.value = input.value.toUpperCase().replace(/[^A-Z]/g, '');
  state.form[name] = input.value;
  if (input.getAttribute('aria-invalid') === 'true') validateField(name);
  if (name === 'cep') {
    if (onlyDigits(input.value).length === 8) {
      lookupCep();
      requestShippingQuote();
    } else {
      resetShipping();
      renderShippingOptions();
      renderCheckoutSummary();
    }
  }
}

function resetShipping() {
  state.shipping = { options: [], selectedId: null, status: 'idle', message: '', key: '' };
}

function renderShippingOptions() {
  const box = document.getElementById('shippingOptions');
  if (!box) return;
  const { status, options, selectedId, message } = state.shipping;
  if (status === 'idle') {
    box.innerHTML = '<p class="co-note">Informe o CEP para ver as opções de frete.</p>';
    return;
  }
  if (status === 'loading') {
    box.innerHTML = '<p class="co-note">Calculando o frete...</p>';
    return;
  }
  if (status === 'error') {
    box.innerHTML = `<p class="form-error">${esc(message)}</p><button type="button" class="btn-secondary btn-block" id="retryQuote">Tentar de novo</button>`;
    document.getElementById('retryQuote').addEventListener('click', () => {
      state.shipping.key = '';
      requestShippingQuote();
    });
    return;
  }
  box.innerHTML = `
    <span class="co-sublabel">Escolha o envio</span>
    ${options
      .map(
        (o) => `
      <label class="choice-card ${o.service_id === selectedId ? 'is-selected' : ''}">
        <input type="radio" name="shipping" value="${o.service_id}" ${o.service_id === selectedId ? 'checked' : ''}>
        <span class="choice-body">
          <span class="choice-title">${esc(o.name)}</span>
          <span class="choice-sub">chega em até ${o.days} ${o.days === 1 ? 'dia útil' : 'dias úteis'}</span>
        </span>
        <span class="choice-price">${formatMoney(o.price_cents)}</span>
      </label>`
      )
      .join('')}
    ${state.shipping.simulated ? '<p class="co-note">Valores de teste, até a integração com os Correios ser ativada.</p>' : ''}
  `;
  box.querySelectorAll('input[name="shipping"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      state.shipping.selectedId = Number(radio.value);
      renderShippingOptions();
      renderCheckoutSummary();
    });
  });
}

function renderPaymentOptions() {
  const box = document.getElementById('paymentOptions');
  if (!box) return;
  const { subtotal, shipping } = computeTotals();
  const ship = shipping || 0;
  const pixTotal = subtotal + ship - Math.round(subtotal * PIX_DISCOUNT_RATE);
  const cardTotal = subtotal + ship;
  const installment = Math.round(cardTotal / 4);
  box.innerHTML = `
    <label class="choice-card choice-card--pix ${state.payment === 'pix' ? 'is-selected' : ''}">
      <input type="radio" name="payment" value="pix" ${state.payment === 'pix' ? 'checked' : ''}>
      <span class="choice-body">
        <span class="choice-title">Pix <span class="choice-badge">5% de desconto</span></span>
        <span class="choice-sub">Aprovação na hora</span>
      </span>
      <span class="choice-price">${formatMoney(pixTotal)}</span>
    </label>
    <label class="choice-card ${state.payment === 'cartao' ? 'is-selected' : ''}">
      <input type="radio" name="payment" value="cartao" ${state.payment === 'cartao' ? 'checked' : ''}>
      <span class="choice-body">
        <span class="choice-title">Cartão de crédito</span>
        <span class="choice-sub">até 4x de ${formatMoney(installment)} sem juros</span>
      </span>
      <span class="choice-price">${formatMoney(cardTotal)}</span>
    </label>
  `;
  box.querySelectorAll('input[name="payment"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      state.payment = radio.value;
      renderCheckoutSummary();
    });
  });
}

function renderCheckoutSummary() {
  const box = document.getElementById('checkoutSummary');
  if (!box) return;
  const { subtotal, shipping, discount, total } = computeTotals();
  const entrega = state.deliveryType === 'entrega';
  let shippingText;
  if (!entrega) shippingText = 'Grátis';
  else if (shipping === null) shippingText = 'Informe o CEP';
  else shippingText = formatMoney(shipping);
  box.innerHTML = `
    <div class="bag-total-row"><span>Subtotal</span><span>${formatMoney(subtotal)}</span></div>
    <div class="bag-total-row"><span>${entrega ? 'Frete' : 'Retirada na loja'}</span><span>${shippingText}</span></div>
    ${discount > 0 ? `<div class="bag-total-row is-discount"><span>Desconto Pix (5%)</span><span>- ${formatMoney(discount)}</span></div>` : ''}
    <div class="bag-total-row is-final"><span>Total</span><span>${formatMoney(total)}</span></div>
  `;
  renderPaymentOptions();
}

/* ---------- Checkout: CEP e frete ---------- */
let cepLookupSeq = 0;
async function lookupCep() {
  const cep = onlyDigits(state.form.cep);
  const seq = ++cepLookupSeq;
  const status = document.getElementById('cepStatus');
  if (status) status.textContent = 'Buscando endereço...';
  try {
    const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
    const data = await res.json();
    if (seq !== cepLookupSeq) return;
    if (data.erro) {
      setFieldError('cep', 'CEP não encontrado. Confira os números.');
      if (status) status.textContent = '';
      return;
    }
    setFieldError('cep', '');
    state.form.rua = data.logradouro || state.form.rua;
    state.form.bairro = data.bairro || state.form.bairro;
    state.form.cidade = data.localidade || state.form.cidade;
    state.form.uf = data.uf || state.form.uf;
    for (const n of ['rua', 'bairro', 'cidade', 'uf']) {
      const el = document.querySelector(`#checkoutForm [name="${n}"]`);
      if (el) el.value = state.form[n];
      if (state.form[n]) setFieldError(n, '');
    }
    if (status) status.textContent = data.logradouro ? '' : 'Esse CEP não traz a rua. Preencha o endereço abaixo.';
  } catch {
    if (seq !== cepLookupSeq) return;
    if (status) status.textContent = 'Não consegui buscar o endereço agora. Preencha manualmente.';
  }
}

let quoteSeq = 0;
async function requestShippingQuote() {
  const cep = onlyDigits(state.form.cep);
  if (cep.length !== 8) {
    resetShipping();
    renderShippingOptions();
    renderCheckoutSummary();
    return;
  }
  const items = state.bag.map((i) => ({ variant_id: i.variant_id, qty: i.qty }));
  const key = `${cep}|${items.map((i) => `${i.variant_id}x${i.qty}`).join(',')}`;
  if (state.shipping.key === key && (state.shipping.status === 'ok' || state.shipping.status === 'loading')) return;
  const seq = ++quoteSeq;
  state.shipping = { options: [], selectedId: null, status: 'loading', message: '', key };
  renderShippingOptions();
  renderCheckoutSummary();
  try {
    const res = await apiRequest('/api/shipping-quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cep, items })
    });
    const data = await res.json();
    if (seq !== quoteSeq) return;
    if (!res.ok) throw new Error(data.error || 'Não foi possível calcular o frete.');
    const options = (data.options || []).slice().sort((a, b) => a.price_cents - b.price_cents);
    if (!options.length) throw new Error('Nenhuma opção de frete para esse CEP. Fale com a gente no WhatsApp.');
    state.shipping = { options, selectedId: options[0].service_id, status: 'ok', message: '', key, simulated: Boolean(data.simulated) };
  } catch (err) {
    if (seq !== quoteSeq) return;
    state.shipping = { options: [], selectedId: null, status: 'error', message: err.message, key: '' };
  }
  renderShippingOptions();
  renderCheckoutSummary();
}

function changeBagQty(variantId, delta) {
  const item = state.bag.find((i) => i.variant_id === variantId);
  if (!item) return;

  const liveProd = state.products.find((p) => p.id === item.product_id);
  const liveVar = liveProd?.variants.find((v) => v.id === variantId);
  const maxStock = liveVar ? liveVar.stock_qty : item.max_stock;

  const next = item.qty + delta;
  if (next <= 0) {
    state.bag = state.bag.filter((i) => i.variant_id !== variantId);
  } else if (next > maxStock) {
    showToast(`Temos apenas ${maxStock} unidade(s) disponíveis no momento.`);
    return;
  } else {
    item.qty = next;
  }
  saveBag();
  renderBagDrawer();
}

/* ---------- Checkout: envio ---------- */
async function handleCheckoutSubmit(event) {
  event.preventDefault();
  const entrega = state.deliveryType === 'entrega';
  const errorBox = document.getElementById('checkoutError');
  errorBox.textContent = '';

  const names = ['name', 'email', 'phone', 'cpf', ...(entrega ? ['cep', 'rua', 'numero', 'bairro', 'cidade', 'uf'] : [])];
  let firstInvalid = null;
  for (const n of names) {
    if (!validateField(n) && !firstInvalid) firstInvalid = n;
  }
  if (firstInvalid) {
    errorBox.textContent = 'Confira os campos destacados acima.';
    document.querySelector(`#checkoutForm [name="${firstInvalid}"]`)?.focus();
    return;
  }
  if (entrega && !selectedShippingOption()) {
    errorBox.textContent = 'Escolha uma opção de frete para continuar.';
    return;
  }

  const submitBtn = document.getElementById('submitCheckoutBtn');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Reservando suas peças...';

  const f = state.form;
  const payload = {
    customer: { name: f.name.trim(), email: f.email.trim(), phone: onlyDigits(f.phone), cpf: onlyDigits(f.cpf) },
    address: entrega
      ? {
          cep: onlyDigits(f.cep),
          rua: f.rua.trim(),
          numero: f.numero.trim(),
          complemento: (f.complemento || '').trim(),
          bairro: f.bairro.trim(),
          cidade: f.cidade.trim(),
          uf: f.uf.trim().toUpperCase()
        }
      : null,
    delivery_type: entrega ? 'entrega' : 'retirada',
    shipping_service_id: entrega ? state.shipping.selectedId : null,
    payment_choice: state.payment,
    items: state.bag.map((i) => ({ variant_id: i.variant_id, qty: i.qty }))
  };

  try {
    const res = await apiRequest('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok || !data.checkout_url) throw new Error(data.error || 'Não foi possível fechar o pedido. Tente de novo.');
    // A sacola só é limpa em pedido.html quando o pagamento é confirmado.
    // Guardamos o pedido pendente para a cliente poder voltar ao pagamento.
    try {
      localStorage.setItem('cleo_modas_pending_order', JSON.stringify({ token: data.public_token, order_number: data.order_number }));
    } catch {}
    window.location.href = data.checkout_url;
  } catch (err) {
    errorBox.textContent = err.message;
    submitBtn.disabled = false;
    submitBtn.textContent = 'Ir para o pagamento';
    fetchStoreData();
  }
}

async function checkUrlReturnParams() {
  const params = new URLSearchParams(window.location.search);
  const pecaParam = params.get('peca');
  if (pecaParam) {
    const target = state.products.find((p) => p.slug === pecaParam || p.id === pecaParam);
    if (target) openProductDrawer(target.id);
  }
}

function bindEvents() {
  document.getElementById('categoryTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    state.category = btn.dataset.category;
    document.querySelectorAll('.tab-btn').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    renderCatalog();
  });

  document.getElementById('searchInput').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderCatalog();
  });

  document.getElementById('sortSelect').addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderCatalog();
  });

  document.getElementById('productDrawerClose').addEventListener('click', closeProductDrawer);
  document.getElementById('productBackdrop').addEventListener('click', closeProductDrawer);
  document.getElementById('open-bag').addEventListener('click', openBagDrawer);
  document.getElementById('bagCloseBtn').addEventListener('click', closeBagDrawer);
  document.getElementById('bagBackdrop').addEventListener('click', closeBagDrawer);
}

updateBagCounter();
bindEvents();
fetchStoreData().then(checkUrlReturnParams);
