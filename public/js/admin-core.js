// Núcleo do painel admin: estado, helpers de formatação, toast, chamadas à API e redimensionamento de foto.
import { apiRequest } from './demo-api.js';

export const state = {
  activeTab: 'resumo',
  mode: 'demo', // 'supabase' | 'demo'
  dashboard: null,
  dashStale: true,
  products: [],
  orders: [],
  orderFilter: 'separar',
  pdvCart: []
};

// Ganchos preenchidos pelo admin.js (evita import circular entre os módulos).
export const hooks = {
  onUnauthorized() {},
  refreshOrders() {}
};

export const $ = (id) => document.getElementById(id);

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function formatMoney(cents) {
  return (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function slugify(text) {
  return (
    String(text || '')
      .normalize('NFD')
      .replace(/[^\x00-\x7F]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'peca'
  );
}

/** SKU automático: slug-cor-tam em maiúsculas. */
export function skuFor(slug, color, size) {
  return `${slug}-${slugify(color)}-${slugify(size)}`.toUpperCase();
}

export function showToast(message, { actionLabel = '', onAction = null, duration = 3400 } = {}) {
  const region = $('adminToastRegion');
  const el = document.createElement('div');
  el.className = 'toast';
  const text = document.createElement('span');
  text.textContent = message;
  el.appendChild(text);
  if (actionLabel && onAction) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = actionLabel;
    btn.addEventListener('click', () => {
      btn.disabled = true;
      el.remove();
      onAction();
    });
    el.appendChild(btn);
  }
  region.appendChild(el);
  setTimeout(() => el.remove(), actionLabel ? Math.max(duration, 7000) : duration);
}

/** Chama a API e devolve o JSON; lança Error com a mensagem do servidor. */
export async function api(url, options = {}) {
  const res = await apiRequest(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    hooks.onUnauthorized();
    throw new Error(data.error || 'Sessão expirada. Entre novamente.');
  }
  if (!res.ok) throw new Error(data.error || 'Erro na operação.');
  return data;
}

export const post = (url, body) => api(url, { method: 'POST', body: JSON.stringify(body || {}) });
export const patch = (url, body) => api(url, { method: 'PATCH', body: JSON.stringify(body || {}) });

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Não consegui abrir essa foto.'));
    };
    img.src = url;
  });
}

/** Redimensiona no navegador (lado maior 1200px) e devolve um data URL webp (qualidade 0,82; jpeg se o aparelho não gerar webp). */
export async function resizeImage(file, maxSide = 1200, quality = 0.82) {
  let source;
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    source = await loadImage(file);
  }
  const w = source.width;
  const h = source.height;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  if (source.close) source.close();
  let url = canvas.toDataURL('image/webp', quality);
  if (!url.startsWith('data:image/webp')) url = canvas.toDataURL('image/jpeg', 0.85);
  return url;
}
