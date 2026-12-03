import { apiRequest } from './demo-api.js';

const WHATSAPP = '5511969300591';
const root = document.getElementById('orderRoot');
const params = new URLSearchParams(window.location.search);
const token = params.get('token') || '';
const simulate = params.get('simular') === '1';

const money = (cents) => (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = (v) =>
  String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Sacola só esvazia quando o pagamento foi confirmado (pago ou depois).
const PAID_OR_LATER = ['pago', 'separacao', 'pronto_retirada', 'enviado', 'entregue', 'pago_sem_estoque'];
const CLOSED = ['expirado', 'cancelado'];

function syncLocalState(order) {
  try {
    if (PAID_OR_LATER.includes(order.status)) localStorage.removeItem('cleo_modas_bag');
    if (PAID_OR_LATER.includes(order.status) || CLOSED.includes(order.status)) {
      const pending = JSON.parse(localStorage.getItem('cleo_modas_pending_order') || 'null');
      if (pending && pending.token === token) localStorage.removeItem('cleo_modas_pending_order');
    }
  } catch {}
}

const STATUS = {
  aguardando_pagamento: { tone: '', title: 'Aguardando pagamento', text: 'Assim que o pagamento for confirmado, avisamos aqui e no seu e-mail. Suas peças ficam reservadas por 30 minutos.' },
  pago: { tone: 'is-ok', title: 'Pagamento confirmado', text: 'Recebemos o seu pagamento. Já vamos separar as suas peças.' },
  separacao: { tone: 'is-ok', title: 'Em separação', text: 'Estamos separando e embalando o seu pedido.' },
  pronto_retirada: { tone: 'is-ok', title: 'Pronto para retirar', text: 'Seu pedido está pronto na loja. Av. Álvaro Guimarães, 611, Planalto. Segunda a sábado das 9h às 18h.' },
  enviado: { tone: 'is-ok', title: 'Enviado', text: 'Seu pedido saiu da loja e está a caminho.' },
  entregue: { tone: 'is-ok', title: 'Entregue', text: 'Seu pedido foi entregue. Obrigada por comprar na Cléo Modas!' },
  expirado: { tone: 'is-bad', title: 'Pedido expirado', text: 'O prazo de 30 minutos para pagar terminou e as peças voltaram ao estoque. Você pode fazer um novo pedido na loja.' },
  cancelado: { tone: 'is-bad', title: 'Pedido cancelado', text: 'Este pedido foi cancelado. Se tiver dúvidas, fale com a gente no WhatsApp.' },
  pago_sem_estoque: { tone: 'is-bad', title: 'Pagamento recebido, peça sem estoque', text: 'Recebemos o pagamento, mas a peça acabou antes da confirmação. Vamos entrar em contato pelo WhatsApp para o estorno ou a troca.' }
};

function render(message) {
  root.innerHTML = message;
}

function renderError(text) {
  render(`
    <h1>Pedido não encontrado</h1>
    <p class="status-text">${esc(text)}</p>
    <div class="order-actions"><a href="./" class="btn-primary btn-block">Voltar à loja</a></div>
  `);
}

function renderOrder(order, notice = '') {
  const st = STATUS[order.status] || { tone: '', title: order.status, text: '' };
  const items = order.items || [];
  const waText = encodeURIComponent(`Olá Cléo Modas! Estou falando do pedido ${order.order_number}.`);
  const tracking = order.tracking_code
    ? `<p class="status-text"><strong>Código de rastreio:</strong> ${esc(order.tracking_code)}</p>
       <p class="status-text"><a href="https://rastreamento.correios.com.br/app/index.php?objeto=${encodeURIComponent(order.tracking_code)}" target="_blank" rel="noopener noreferrer">Rastrear nos Correios</a></p>`
    : '';
  const showSim = simulate && order.status === 'aguardando_pagamento';
  const payUrl = /^https:\/\//.test(order.checkout_url || '') ? order.checkout_url : '';
  const showPay = !showSim && order.status === 'aguardando_pagamento' && payUrl;

  render(`
    <p class="order-number">Pedido <strong>${esc(order.order_number)}</strong></p>
    <h1>${esc(st.title)}</h1>
    <div class="status-box ${st.tone}">
      <p class="status-text">${esc(st.text)}</p>
      ${order.status === 'enviado' ? tracking : ''}
      ${order.status === 'entregue' && order.tracking_code ? tracking : ''}
    </div>
    ${notice ? `<p class="status-text" role="status">${esc(notice)}</p>` : ''}
    ${showPay ? `<div class="order-actions"><a class="btn-primary btn-block" id="payNow" href="${esc(payUrl)}">Pagar agora</a></div>` : ''}
    ${
      showSim
        ? `<div class="sim-box">
             <p><strong>Modo de teste.</strong> O pagamento real ainda não está ligado. Use os botões para simular.</p>
             <button type="button" class="btn-primary btn-block" id="simApprove">Aprovar pagamento (teste)</button>
             <button type="button" class="btn-secondary btn-block" id="simReject">Recusar (teste)</button>
           </div>`
        : ''
    }
    <ul class="order-items">
      ${items
        .map(
          (i) => `<li>
            <span>${i.qty}x ${esc(i.product_name)}<span class="item-meta">${esc(i.color_name || '')}${i.size ? ` · Tam ${esc(i.size)}` : ''}</span></span>
            <span class="item-price">${money(i.unit_price_cents * i.qty)}</span>
          </li>`
        )
        .join('')}
    </ul>
    <div class="bag-totals">
      <div class="bag-total-row"><span>Subtotal</span><span>${money(order.subtotal_cents)}</span></div>
      <div class="bag-total-row"><span>${order.delivery_type === 'retirada' ? 'Retirada na loja' : `Frete${order.shipping_service ? ` (${esc(order.shipping_service)})` : ''}`}</span><span>${Number(order.shipping_cents) ? money(order.shipping_cents) : 'Grátis'}</span></div>
      ${Number(order.discount_cents) ? `<div class="bag-total-row is-discount"><span>Desconto Pix (5%)</span><span>- ${money(order.discount_cents)}</span></div>` : ''}
      <div class="bag-total-row is-final"><span>Total</span><span>${money(order.total_cents)}</span></div>
    </div>
    <div class="order-actions">
      <a class="btn-primary btn-block" href="https://api.whatsapp.com/send?phone=${WHATSAPP}&text=${waText}" target="_blank" rel="noopener noreferrer">Falar com a loja no WhatsApp</a>
      <a class="btn-secondary btn-block" href="./">Continuar comprando</a>
    </div>
  `);

  if (showSim) {
    document.getElementById('simApprove').addEventListener('click', () => simulatePayment('approve'));
    document.getElementById('simReject').addEventListener('click', () => simulatePayment('reject'));
  }
}

async function simulatePayment(result) {
  document.querySelectorAll('.sim-box button').forEach((b) => (b.disabled = true));
  try {
    const res = await apiRequest(`/api/simulate-payment?token=${encodeURIComponent(token)}&result=${result}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Não foi possível simular o pagamento.');
    }
    await load(result === 'reject' ? 'Pagamento recusado (teste). O pedido continua reservado até o prazo acabar.' : '');
  } catch (err) {
    document.querySelectorAll('.sim-box button').forEach((b) => (b.disabled = false));
    alert(err.message);
  }
}

async function load(notice = '') {
  if (!token) return renderError('Link sem código do pedido. Use o link que enviamos para você.');
  try {
    const res = await apiRequest(`/api/order-status?token=${encodeURIComponent(token)}`);
    const data = await res.json();
    if (!res.ok) return renderError(data.error || 'Não encontramos esse pedido.');
    const order = data.order || data;
    syncLocalState(order);
    renderOrder(order, notice);
  } catch {
    renderError('Não foi possível carregar o pedido agora. Tente de novo em instantes.');
  }
}

load();
