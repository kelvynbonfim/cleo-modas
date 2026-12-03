// Aba Pedidos online: filtros, cartões e ações de status.
import { $, esc, state, formatMoney, formatDate, showToast, patch } from './admin-core.js';

export const STATUS_LABEL = {
  aguardando_pagamento: 'Aguardando pagamento',
  pago: 'Pago',
  separacao: 'Em separação',
  pronto_retirada: 'Pronto p/ retirada',
  enviado: 'Enviado',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
  expirado: 'Expirado',
  pago_sem_estoque: 'Pago sem estoque'
};

export const FILTERS = [
  { id: 'separar', label: 'Para separar', statuses: ['pago', 'separacao', 'pronto_retirada'] },
  { id: 'enviados', label: 'Enviados', statuses: ['enviado'] },
  { id: 'entregues', label: 'Entregues', statuses: ['entregue'] },
  { id: 'outros', label: 'Outros', statuses: ['aguardando_pagamento', 'expirado', 'cancelado', 'pago_sem_estoque'] }
];

/** Pedidos online que pedem ação da loja (conta da aba). */
export function countToSeparate(orders = state.orders) {
  return orders.filter((o) => o.channel !== 'balcao' && FILTERS[0].statuses.includes(o.status)).length;
}

function onlineOrders() {
  return state.orders.filter((o) => o.channel !== 'balcao');
}

function whatsappLink(order) {
  let digits = String(order.customer_phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length <= 11) digits = `55${digits}`;
  const first = String(order.customer_name || '').split(' ')[0];
  const text = `Olá ${first}, aqui é da Cléo Modas sobre o seu pedido ${order.order_number}.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function addressText(order) {
  const a = order.shipping_address_json;
  if (a && (a.rua || a.cep)) {
    const line1 = `${a.rua || ''}, ${a.numero || 's/n'}${a.complemento ? ` - ${a.complemento}` : ''}`;
    return [order.customer_name, line1, a.bairro, `${a.cidade || ''}/${a.uf || ''} - CEP ${a.cep || ''}`].filter(Boolean).join('\n');
  }
  return [order.customer_name, order.shipping_address].filter(Boolean).join('\n');
}

function deliveryHtml(o) {
  if (o.delivery_type === 'retirada') return '<strong>Retirada na loja</strong>';
  const service = o.shipping_service ? `${esc(o.shipping_service)} · ` : '';
  return `<strong>${service}Entrega</strong><br>${esc(addressText(o)).replace(/\n/g, '<br>')}`;
}

function paymentLabel(o) {
  if (o.payment_choice === 'pix') return 'Pix (5% off)';
  if (o.payment_choice === 'cartao') return 'Cartão';
  return o.payment_method || '';
}

function actionsHtml(o) {
  const id = esc(o.id);
  const cancel = `<button type="button" class="btn-danger-outline" data-act="cancel" data-id="${id}">Cancelar</button>`;
  const copy = o.delivery_type === 'entrega' ? `<button type="button" class="btn-secondary" data-act="copy" data-id="${id}">Copiar endereço</button>` : '';
  switch (o.status) {
    case 'pago':
      return `<button type="button" class="btn-action" data-act="separado" data-id="${id}">Separado</button>${copy}${cancel}`;
    case 'separacao':
      if (o.delivery_type === 'retirada') {
        return `<button type="button" class="btn-action" data-act="pronto" data-id="${id}">Pronto p/ retirada</button>${cancel}`;
      }
      return `<div class="ship-row">
          <input type="text" id="trk-${id}" placeholder="Código de rastreio" value="${esc(o.tracking_code || '')}" autocomplete="off" autocapitalize="characters">
          <button type="button" class="btn-action" data-act="enviado" data-id="${id}">Enviado</button>
        </div>${copy}${cancel}`;
    case 'pronto_retirada':
      return `<button type="button" class="btn-action" data-act="entregue" data-id="${id}">Entregue</button>${cancel}`;
    case 'enviado':
      return `<button type="button" class="btn-action" data-act="entregue" data-id="${id}">Entregue</button>`;
    case 'aguardando_pagamento':
    case 'pago_sem_estoque':
      return cancel;
    default:
      return '';
  }
}

function orderHtml(o) {
  const alert = o.status === 'pago_sem_estoque';
  const wa = whatsappLink(o);
  return `
    <article class="order-block ${alert ? 'is-alert' : ''}" data-oid="${esc(o.id)}">
      <div class="order-top">
        <div>
          <h3>${esc(o.order_number)}</h3>
          <p class="muted-note">${esc(formatDate(o.created_at))}</p>
        </div>
        <span class="status-pill ${alert ? 'is-alert' : ''}">${esc(STATUS_LABEL[o.status] || o.status)}</span>
      </div>
      ${alert ? '<p class="alert-hint">Cliente pagou, mas não há estoque: estornar no Mercado Pago.</p>' : ''}
      <p class="order-line"><strong>${esc(o.customer_name)}</strong>${
        wa ? ` · <a class="link-wa" href="${esc(wa)}" target="_blank" rel="noopener noreferrer">WhatsApp ${esc(o.customer_phone)}</a>` : ''
      }</p>
      <ul class="order-items">
        ${(o.items || []).map((i) => `<li>${esc(i.qty)}x ${esc(i.product_name)} <span class="muted-note">(tam. ${esc(i.size)}, ${esc(i.color_name)})</span></li>`).join('')}
      </ul>
      <p class="order-line">${deliveryHtml(o)}</p>
      ${o.tracking_code ? `<p class="order-line">Rastreio: <strong>${esc(o.tracking_code)}</strong></p>` : ''}
      <p class="order-line">Total <strong>${esc(formatMoney(o.total_cents))}</strong> · ${esc(paymentLabel(o))}</p>
      <div class="order-actions">${actionsHtml(o)}</div>
    </article>`;
}

export function renderOrders() {
  const online = onlineOrders();
  $('ordersFilters').innerHTML = FILTERS.map((f) => {
    const n = online.filter((o) => f.statuses.includes(o.status)).length;
    return `<button type="button" class="chip ${state.orderFilter === f.id ? 'is-active' : ''}" data-filter="${f.id}" role="tab" aria-selected="${state.orderFilter === f.id}">${esc(f.label)}<span class="chip-n">${n}</span></button>`;
  }).join('');

  const filter = FILTERS.find((f) => f.id === state.orderFilter) || FILTERS[0];
  const list = online
    .filter((o) => filter.statuses.includes(o.status))
    .sort((a, b) => (filter.id === 'separar' ? 1 : -1) * (new Date(a.created_at) - new Date(b.created_at)));

  const box = $('ordersList');
  box.innerHTML = list.length ? list.map(orderHtml).join('') : '<p class="empty-state">Nenhum pedido nesta lista.</p>';

  const count = countToSeparate();
  const badge = $('ordersTabCount');
  badge.textContent = String(count);
  badge.hidden = count === 0;
}

async function changeStatus(order, status, extra = {}) {
  const data = await patch(`/api/admin/orders/${order.id}/status`, { status, ...extra });
  Object.assign(order, data.order || {}, { status });
  state.dashStale = true;
  return data;
}

async function onOrdersClick(e) {
  const filterBtn = e.target.closest('[data-filter]');
  if (filterBtn) {
    state.orderFilter = filterBtn.dataset.filter;
    renderOrders();
    return;
  }
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const order = state.orders.find((o) => o.id === btn.dataset.id);
  if (!order) return;
  const act = btn.dataset.act;

  if (act === 'copy') {
    const text = addressText(order);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Endereço copiado.');
    } catch {
      window.prompt('Copie o endereço:', text);
    }
    return;
  }

  btn.disabled = true;
  try {
    if (act === 'separado') {
      await changeStatus(order, 'separacao');
      showToast(`${order.order_number} em separação.`);
    } else if (act === 'pronto') {
      await changeStatus(order, 'pronto_retirada');
      showToast(`${order.order_number} pronto para retirada.`);
    } else if (act === 'enviado') {
      const input = document.getElementById(`trk-${order.id}`);
      const code = (input?.value || '').trim();
      if (!code) {
        showToast('Digite o código de rastreio antes de marcar como enviado.');
        input?.focus();
        btn.disabled = false;
        return;
      }
      await changeStatus(order, 'enviado', { tracking_code: code });
      showToast(`${order.order_number} enviado.`);
    } else if (act === 'entregue') {
      await changeStatus(order, 'entregue');
      showToast(`${order.order_number} entregue.`);
    } else if (act === 'cancel') {
      const paid = ['pago', 'separacao', 'pronto_retirada', 'pago_sem_estoque'].includes(order.status);
      const msg = `Cancelar o pedido ${order.order_number}? As peças voltam para o estoque.${paid ? '\n\nO cliente já pagou: faça o estorno no Mercado Pago.' : ''}`;
      if (!window.confirm(msg)) {
        btn.disabled = false;
        return;
      }
      const data = await changeStatus(order, 'cancelado');
      showToast(`Pedido cancelado. ${data.restoredItems || 0} peça(s) voltaram ao estoque.`);
      await refreshAfterCancel();
    }
  } catch (err) {
    showToast(err.message);
  }
  renderOrders();
}

// o cancelamento mexe no estoque: marca a lista de produtos como velha
let staleProductsHook = () => {};
export function onProductsStale(fn) {
  staleProductsHook = fn;
}
async function refreshAfterCancel() {
  await staleProductsHook();
}

export function initOrders() {
  $('ordersFilters').addEventListener('click', onOrdersClick);
  $('ordersList').addEventListener('click', onOrdersClick);
}
