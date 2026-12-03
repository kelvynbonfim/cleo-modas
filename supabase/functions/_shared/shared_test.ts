import { assert, assertEquals, assertFalse, assertRejects } from "jsr:@std/assert@1";
import { isValidCpf, normalizeCep, validateCheckout } from "./validation.ts";
import {
  buildPreferenceBody, computeSignature, createPreference, fetchPayment, type OrderItemRow, type OrderRow,
  REFUNDABLE_ORDER_STATUSES, refundNote, sumPreferenceCents, verifySignature,
} from "./mercadopago.ts";
import { NotConfiguredError } from "./env.ts";
import { clientIp, GENERIC_CHECKOUT_ERROR, publicCheckoutError } from "./checkout_errors.ts";
import { buildCalculateBody, parseOptions, quoteMelhorEnvio, simulatedOptions } from "./melhorenvio.ts";
import { corsHeaders } from "./cors.ts";
import { buildAlertMessage, sendPush } from "./notify.ts";

const order = (over: Partial<OrderRow> = {}): OrderRow => ({
  id: "11111111-1111-4111-8111-111111111111", order_number: "CM-1001",
  public_token: "22222222-2222-4222-8222-222222222222",
  customer_name: "Maria da Silva", customer_email: "m@x.com", customer_cpf: "52998224725",
  payment_choice: "cartao", subtotal_cents: 19980, discount_cents: 0, shipping_cents: 2500, total_cents: 22480,
  ...over,
});
const items: OrderItemRow[] = [
  { sku: "A-1", product_name: "Blusa", color_name: "Azul", size: "M", qty: 2, unit_price_cents: 6990 },
  { sku: "B-1", product_name: "Saia", color_name: "Preta", size: "P", qty: 1, unit_price_cents: 6000 },
];
const ctx = { siteUrl: "https://site.test", supabaseUrl: "https://p.supabase.co", now: new Date("2026-01-01T12:00:00Z") };

Deno.test("CPF: válido, inválido, repetido", () => {
  assert(isValidCpf("529.982.247-25"));
  assertFalse(isValidCpf("529.982.247-24"));
  assertFalse(isValidCpf("111.111.111-11"));
  assertFalse(isValidCpf("123"));
});

Deno.test("CEP normaliza", () => {
  assertEquals(normalizeCep("09710-000"), "09710000");
  assertEquals(normalizeCep("123"), null);
});

Deno.test("validateCheckout: erros em português e sucesso", () => {
  const base = {
    customer: { name: "Maria Silva", email: "m@x.com", phone: "11999998888", cpf: "52998224725" },
    address: { cep: "09710000", rua: "R", numero: "1", bairro: "B", cidade: "C", uf: "sp" },
    delivery_type: "entrega", shipping_service_id: 1, payment_choice: "pix",
    items: [{ variant_id: "33333333-3333-4333-8333-333333333333", qty: 1 }],
  };
  const ok = validateCheckout(base);
  assert(ok.ok);
  const bad = validateCheckout({ ...base, customer: { ...base.customer, cpf: "11111111111" } });
  assert(!bad.ok && bad.error.includes("CPF"));
  const noAddr = validateCheckout({ ...base, address: null });
  assert(!noAddr.ok);
  const pickup = validateCheckout({ ...base, delivery_type: "retirada", address: null });
  assert(pickup.ok && pickup.value.address === null && pickup.value.shipping_service_id === null);
});

Deno.test("preferência cartão: itens, frete, exclusões, parcelas, total", () => {
  const b: any = buildPreferenceBody(order(), items, ctx);
  assertEquals(b.items.length, 3);
  assertEquals(sumPreferenceCents(b), 22480);
  assertEquals(b.payment_methods.installments, 12);
  assertEquals(b.payment_methods.excluded_payment_types.map((x: any) => x.id), ["bank_transfer", "ticket"]);
  assertEquals(b.external_reference, order().id);
  assertEquals(b.notification_url, "https://p.supabase.co/functions/v1/mp-webhook");
  assertEquals(b.back_urls.success, "https://site.test/pedido.html?token=22222222-2222-4222-8222-222222222222");
  assertEquals(b.auto_return, "approved");
  assertEquals(b.expires, true);
  assertEquals(b.expiration_date_to, "2026-01-01T12:30:00.000+00:00");
  assertEquals(b.payer.identification, { type: "CPF", number: "52998224725" });
  assertEquals(b.date_of_expiration, undefined);
});

Deno.test("preferência pix: linha única com desconto, total igual ao pedido", () => {
  const o = order({ payment_choice: "pix", discount_cents: 999, total_cents: 22480 - 999 });
  const b: any = buildPreferenceBody(o, items, ctx);
  assertEquals(sumPreferenceCents(b), o.total_cents);
  assertEquals(b.items.length, 2);
  assertEquals(b.payment_methods.installments, undefined);
  assertEquals(b.payment_methods.excluded_payment_types.map((x: any) => x.id), ["credit_card", "debit_card", "ticket"]);
  assertEquals(b.date_of_expiration, "2026-01-01T12:30:00.000+00:00");
});

Deno.test("retirada: sem linha de frete", () => {
  const b: any = buildPreferenceBody(order({ shipping_cents: 0, total_cents: 19980 }), items, ctx);
  assertEquals(sumPreferenceCents(b), 19980);
  assert(!b.items.some((i: any) => i.id === "FRETE"));
});

Deno.test("createPreference usa fetch mockado", async () => {
  let seen: { url: string; auth: string } | null = null;
  const f = ((url: string, init: RequestInit) => {
    seen = { url, auth: (init.headers as Record<string, string>).Authorization };
    return Promise.resolve(new Response(JSON.stringify({ id: "pref1", init_point: "https://mp/pay" }), { status: 201 }));
  }) as unknown as typeof fetch;
  const r = await createPreference("APP_USR-x", {}, f);
  assertEquals(r, { id: "pref1", checkoutUrl: "https://mp/pay" });
  assertEquals(seen!.url, "https://api.mercadopago.com/checkout/preferences");
  assertEquals(seen!.auth, "Bearer APP_USR-x");
});

Deno.test("fetchPayment: parse e 404", async () => {
  const ok = (() => Promise.resolve(new Response(JSON.stringify({
    id: 99, status: "approved", external_reference: "abc", transaction_amount: 224.8, payment_method_id: "pix",
  })))) as unknown as typeof fetch;
  assertEquals(await fetchPayment("t", "99", ok), {
    id: "99", status: "approved", externalReference: "abc", amountCents: 22480, paymentMethodId: "pix",
  });
  const nf = (() => Promise.resolve(new Response("{}", { status: 404 }))) as unknown as typeof fetch;
  assertEquals(await fetchPayment("t", "1", nf), null);
});

Deno.test("assinatura do webhook: válida, inválida, id maiúsculo", async () => {
  const secret = "s3cret";
  const v1 = await computeSignature(secret, "ABC123", "req-1", "1700000000");
  const header = `ts=1700000000,v1=${v1}`;
  assert(await verifySignature(secret, header, "req-1", "abc123"));
  assert(await verifySignature(secret, header, "req-1", "ABC123"));
  assertFalse(await verifySignature(secret, header, "req-2", "abc123"));
  assertFalse(await verifySignature("outro", header, "req-1", "abc123"));
  assertFalse(await verifySignature(secret, `ts=1700000000,v1=${"0".repeat(64)}`, "req-1", "abc123"));
  assertFalse(await verifySignature(secret, null, "req-1", "abc123"));
  assertFalse(await verifySignature("", header, "req-1", "abc123"));
});

Deno.test("Melhor Envio: parse filtra erros e converte centavos", () => {
  const opts = parseOptions([
    { id: 1, name: "PAC", price: "25.90", delivery_time: 8 },
    { id: 2, name: "SEDEX", price: "40.10", custom_price: "39.00", custom_delivery_time: 3 },
    { id: 17, name: "Mini Envios", error: "Dimensões excedem" },
    { id: 3, name: "X", price: "abc" },
  ]);
  assertEquals(opts, [
    { service_id: 1, name: "PAC", price_cents: 2590, days: 8 },
    { service_id: 2, name: "SEDEX", price_cents: 3900, days: 3 },
  ]);
  assertEquals(parseOptions({ message: "x" }), []);
});

Deno.test("Melhor Envio: requisição e fallback simulado", async () => {
  const cfg = { token: "tok", sandbox: true, originCep: "09710000", boxW: 20, boxH: 10, boxL: 30 };
  let seen: any;
  const f = ((url: string, init: RequestInit) => {
    seen = { url, headers: init.headers, body: JSON.parse(String(init.body)) };
    return Promise.resolve(new Response(JSON.stringify([{ id: 1, name: "PAC", price: "20.00", delivery_time: 5 }])));
  }) as unknown as typeof fetch;
  const r = await quoteMelhorEnvio(cfg, "01001000", 900, f);
  assertEquals(r.options.length, 1);
  assertEquals(seen.url, "https://sandbox.melhorenvio.com.br/api/v2/me/shipment/calculate");
  assertEquals(seen.headers["User-Agent"], "Cleo Modas (loja online)");
  assertEquals(seen.body.services, "1,2,17");
  assertEquals(seen.body.package.weight, 0.9);
  assertEquals(buildCalculateBody(cfg, "01001000", 900).to.postal_code, "01001000");
  const sim = await quoteMelhorEnvio({ ...cfg, token: "", simulation: true }, "01001000", 900, f);
  assertEquals(sim, { options: simulatedOptions(), simulated: true });
  assertEquals(sim.options.map((o) => [o.price_cents, o.days]), [[2500, 8], [4000, 3]]);
});

Deno.test("Melhor Envio: sem token e sem SIMULATION_ENABLED recusa (frete não configurado)", async () => {
  const cfg = { token: "", sandbox: true, originCep: "09710000", boxW: 20, boxH: 10, boxL: 30 };
  const f = (() => { throw new Error("não devia chamar a API"); }) as unknown as typeof fetch;
  const e = await assertRejects(() => quoteMelhorEnvio(cfg, "01001000", 900, f), NotConfiguredError);
  assertEquals((e as NotConfiguredError).what, "frete");
  await assertRejects(() => quoteMelhorEnvio({ ...cfg, simulation: false }, "01001000", 900, f), NotConfiguredError);
});

Deno.test("CORS: origem permitida, negada e vazio", () => {
  const req = (o: string) => new Request("https://x", { headers: { origin: o } });
  assertEquals(corsHeaders(req("https://a.com"), "https://a.com, https://b.com/")["Access-Control-Allow-Origin"], "https://a.com");
  assertEquals(corsHeaders(req("https://evil.com"), "https://a.com")["Access-Control-Allow-Origin"], undefined);
  // vazio nunca vira "*": só localhost para desenvolvimento
  assertEquals(corsHeaders(req("https://a.com"), "")["Access-Control-Allow-Origin"], undefined);
  assertEquals(corsHeaders(req("http://localhost:5173"), "")["Access-Control-Allow-Origin"], "http://localhost:5173");
  assertEquals(corsHeaders(req("http://localhost"), undefined)["Access-Control-Allow-Origin"], "http://localhost");
  assertEquals(corsHeaders(req("http://localhost.evil.com"), "")["Access-Control-Allow-Origin"], undefined);
  assertEquals(corsHeaders(req("https://localhost:3000"), "")["Access-Control-Allow-Origin"], undefined);
  // com lista configurada, localhost não é liberado
  assertEquals(corsHeaders(req("http://localhost:5173"), "https://a.com")["Access-Control-Allow-Origin"], undefined);
});

Deno.test("checkout: só mensagens de negócio chegam ao cliente", () => {
  const est = "Estoque insuficiente: Blusa (tam. M, Azul). Disponivel: 1, pedido: 2.";
  assertEquals(publicCheckoutError(est), { message: est, known: true });
  const ind = publicCheckoutError("Peca indisponivel (3f2a0000-0000-4000-8000-000000000000).");
  assert(ind.known && !ind.message.includes("3f2a"));
  const lim = "Você já tem um pedido aguardando pagamento. Conclua ou aguarde 30 minutos.";
  assertEquals(publicCheckoutError(lim), { message: lim, known: true });
  for (const raw of ['duplicate key value violates unique constraint "orders_pkey"', "permission denied for table orders", "", null]) {
    assertEquals(publicCheckoutError(raw), { message: GENERIC_CHECKOUT_ERROR, known: false });
  }
});

Deno.test("IP do cliente: primeiro valor de x-forwarded-for", () => {
  const r = (h: Record<string, string>) => new Request("https://x", { headers: h });
  assertEquals(clientIp(r({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" })), "203.0.113.5");
  assertEquals(clientIp(r({ "x-forwarded-for": " 198.51.100.7 " })), "198.51.100.7");
  assertEquals(clientIp(r({})), "desconhecido");
});

Deno.test("estorno/contestação: nota com marcador e status que contam", () => {
  const n = refundNote("123", "charged_back", new Date("2026-03-04T10:00:00Z"));
  assert(n.startsWith("[MP 123 charged_back]") && n.includes("contestado") && n.includes("2026-03-04"));
  assert(refundNote("9", "refunded").includes("estornado"));
  assert(REFUNDABLE_ORDER_STATUSES.includes("pago") && REFUNDABLE_ORDER_STATUSES.includes("separacao") && REFUNDABLE_ORDER_STATUSES.includes("enviado"));
  assertFalse(REFUNDABLE_ORDER_STATUSES.includes("cancelado"));
});

Deno.test("aviso genérico ao dono escapa HTML", () => {
  const m = buildAlertMessage("Pagamento <b>x</b>", ["Cliente: A & B"], "https://s/admin.html");
  assert(m.html.includes("&lt;b&gt;") && m.html.includes("A &amp; B"));
  assert(m.text.includes("https://s/admin.html"));
});

Deno.test("push: remove inscrição 410 e conta entregas", async () => {
  const deleted: string[] = [];
  const db: any = {
    from: () => ({
      select: () => Promise.resolve({ data: [
        { id: "1", endpoint: "e1", p256dh: "p", auth: "a" },
        { id: "2", endpoint: "e2", p256dh: "p", auth: "a" },
      ], error: null }),
      delete: () => ({ eq: (_c: string, id: string) => { deleted.push(id); return Promise.resolve({}); } }),
    }),
  };
  const sender = (sub: { endpoint: string }) =>
    sub.endpoint === "e2" ? Promise.reject({ statusCode: 410 }) : Promise.resolve({});
  const n = await sendPush(db, { title: "t", text: "x", html: "", url: "u" }, sender);
  assertEquals(n, 1);
  assertEquals(deleted, ["2"]);
});
