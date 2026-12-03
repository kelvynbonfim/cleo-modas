const MP_API = "https://api.mercadopago.com";
type FetchFn = typeof fetch;

export interface OrderRow {
  id: string;
  order_number: string;
  public_token: string;
  customer_name: string;
  customer_email: string;
  customer_cpf: string;
  payment_choice: "pix" | "cartao";
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  total_cents: number;
  status?: string;
  [k: string]: unknown;
}
export interface OrderItemRow {
  sku: string; product_name: string; color_name: string; size: string; qty: number; unit_price_cents: number;
}

export const reais = (cents: number) => Math.round(cents) / 100;

export interface PreferenceContext {
  siteUrl: string;
  supabaseUrl: string;
  now?: Date;
  windowMinutes?: number;
}

function offsetIso(d: Date): string {
  return d.toISOString().replace("Z", "+00:00");
}

/**
 * Monta o corpo da preferência. Garante que a soma dos itens = order.total_cents.
 * - cartão (sem desconto): uma linha por item + frete.
 * - pix (com desconto): MP não aceita valor negativo, então vira uma linha única do pedido já com
 *   desconto + frete.
 */
export function buildPreferenceBody(order: OrderRow, items: OrderItemRow[], ctx: PreferenceContext) {
  const now = ctx.now ?? new Date();
  const expires = new Date(now.getTime() + (ctx.windowMinutes ?? 30) * 60_000);
  const token = encodeURIComponent(order.public_token);
  const back = `${ctx.siteUrl}/pedido.html?token=${token}`;

  const mpItems: Record<string, unknown>[] = [];
  const itemsAfterDiscount = order.subtotal_cents - order.discount_cents;
  if (order.discount_cents > 0) {
    mpItems.push({
      id: order.order_number,
      title: `Pedido ${order.order_number} - Cléo Modas (desconto Pix incluso)`,
      quantity: 1,
      currency_id: "BRL",
      unit_price: reais(itemsAfterDiscount),
    });
  } else {
    for (const it of items) {
      mpItems.push({
        id: it.sku,
        title: `${it.product_name} (${it.color_name} / ${it.size})`,
        quantity: it.qty,
        currency_id: "BRL",
        unit_price: reais(it.unit_price_cents),
      });
    }
  }
  if (order.shipping_cents > 0) {
    mpItems.push({ id: "FRETE", title: "Frete", quantity: 1, currency_id: "BRL", unit_price: reais(order.shipping_cents) });
  }

  const payment_methods: Record<string, unknown> =
    order.payment_choice === "pix"
      ? { excluded_payment_types: [{ id: "credit_card" }, { id: "debit_card" }, { id: "ticket" }] }
      : { excluded_payment_types: [{ id: "bank_transfer" }, { id: "ticket" }], installments: 12 };

  const [first, ...rest] = order.customer_name.trim().split(/\s+/);
  const body: Record<string, unknown> = {
    items: mpItems,
    payer: {
      name: first,
      surname: rest.join(" "),
      email: order.customer_email,
      identification: { type: "CPF", number: order.customer_cpf },
    },
    external_reference: order.id,
    statement_descriptor: "CLEO MODAS",
    notification_url: `${ctx.supabaseUrl}/functions/v1/mp-webhook`,
    back_urls: { success: back, failure: back, pending: back },
    auto_return: "approved",
    expires: true,
    expiration_date_from: offsetIso(now),
    expiration_date_to: offsetIso(expires),
    payment_methods,
  };
  if (order.payment_choice === "pix") body.date_of_expiration = offsetIso(expires);
  return body;
}

export function sumPreferenceCents(body: { items: { quantity: number; unit_price: number }[] }): number {
  return body.items.reduce((s, i) => s + Math.round(i.unit_price * 100) * i.quantity, 0);
}

export async function createPreference(token: string, body: unknown, fetchImpl: FetchFn = fetch) {
  const res = await fetchImpl(`${MP_API}/checkout/preferences`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Mercado Pago recusou a preferência (${res.status}).`);
  const url = String(token).startsWith("TEST-") ? (data.sandbox_init_point || data.init_point) : (data.init_point || data.sandbox_init_point);
  if (!data.id || !url) throw new Error("Resposta inesperada do Mercado Pago.");
  return { id: String(data.id), checkoutUrl: String(url) };
}

export interface PaymentInfo {
  id: string; status: string; externalReference: string; amountCents: number; paymentMethodId: string;
}

/** Retorna null se o pagamento não existe (404). */
export async function fetchPayment(token: string, paymentId: string, fetchImpl: FetchFn = fetch): Promise<PaymentInfo | null> {
  const res = await fetchImpl(`${MP_API}/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Mercado Pago respondeu ${res.status} ao buscar o pagamento.`);
  const d = await res.json();
  return {
    id: String(d.id),
    status: String(d.status ?? ""),
    externalReference: String(d.external_reference ?? ""),
    amountCents: Math.round(Number(d.transaction_amount ?? 0) * 100),
    paymentMethodId: String(d.payment_method_id ?? ""),
  };
}

// ---- assinatura do webhook ----

export function parseSignatureHeader(h: string | null): { ts: string; v1: string } | null {
  if (!h) return null;
  let ts = "", v1 = "";
  for (const part of h.split(",")) {
    const [k, ...v] = part.split("=");
    const key = k.trim(), val = v.join("=").trim();
    if (key === "ts") ts = val;
    else if (key === "v1") v1 = val;
  }
  return ts && v1 ? { ts, v1 } : null;
}

export function buildManifest(dataId: string, requestId: string, ts: string): string {
  const id = /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId;
  return `id:${id};request-id:${requestId};ts:${ts};`;
}

async function hmacHex(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function computeSignature(secret: string, dataId: string, requestId: string, ts: string): Promise<string> {
  return await hmacHex(secret, buildManifest(dataId, requestId, ts));
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function verifySignature(
  secret: string,
  signatureHeader: string | null,
  requestId: string | null,
  dataId: string,
): Promise<boolean> {
  if (!secret) return false;
  const parsed = parseSignatureHeader(signatureHeader);
  if (!parsed || !requestId || !dataId) return false;
  const expected = await computeSignature(secret, dataId, requestId, parsed.ts);
  return safeEqual(expected, parsed.v1.toLowerCase());
}

/** Estorno ou contestação de um pagamento já aprovado. */
export const REFUND_LABELS: Record<string, string> = { refunded: "estornado", charged_back: "contestado" };
/** Pedidos em que o dinheiro já tinha sido aceito e o estoque baixado. */
export const REFUNDABLE_ORDER_STATUSES = ["pago", "separacao", "pronto_retirada", "enviado", "entregue"];

/** Linha para orders.notes. O marcador "[MP id status]" evita anotar duas vezes o mesmo evento. */
export function refundNote(paymentId: string, status: string, now: Date = new Date()): string {
  const label = REFUND_LABELS[status] ?? status;
  return `[MP ${paymentId} ${status}] Pagamento ${label} em ${now.toISOString().slice(0, 10)}. Conferir no Mercado Pago; o estoque não foi alterado.`;
}
