import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { env, envFlag, NotConfiguredError, siteUrl } from "../_shared/env.ts";
import { clientIp, publicCheckoutError } from "../_shared/checkout_errors.ts";
import { serviceClient } from "../_shared/supabase.ts";
import { quoteForCart } from "../_shared/shipping.ts";
import { buildPreferenceBody, createPreference, type OrderItemRow, type OrderRow } from "../_shared/mercadopago.ts";
import { validateCheckout } from "../_shared/validation.ts";

Deno.serve(async (req) => {
  const origins = env("ALLOWED_ORIGINS");
  const pre = handleOptions(req, origins);
  if (pre) return pre;
  const reply = (body: unknown, status = 200) => jsonResponse(req, origins, body, status);
  if (req.method !== "POST") return reply({ error: "Método não permitido." }, 405);

  let orderId: string | null = null;
  const db = (() => { try { return serviceClient(); } catch { return null; } })();
  if (!db) return reply({ error: "Loja não configurada no servidor." }, 500);

  const mpConfigured = !!env("MP_ACCESS_TOKEN");
  // Sem Mercado Pago, só o modo de simulação explícito deixa o pedido seguir.
  if (!mpConfigured && !envFlag("SIMULATION_ENABLED")) return reply({ error: "Pagamento ainda não configurado." }, 503);

  // Limite por IP: 10 tentativas a cada 15 minutos (linhas antigas somem em release_expired_orders).
  const ip = clientIp(req);
  try {
    const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { count, error: cErr } = await db
      .from("checkout_attempts").select("id", { count: "exact", head: true }).eq("ip", ip).gte("created_at", since);
    if (cErr) throw cErr;
    if ((count ?? 0) >= 10) return reply({ error: "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo." }, 429);
    const { error: iErr } = await db.from("checkout_attempts").insert({ ip });
    if (iErr) throw iErr;
  } catch (e) {
    // Falha do limitador não derruba a venda.
    console.error("[checkout] limite por IP", e);
  }

  try {
    const parsed = validateCheckout(await req.json().catch(() => ({})));
    if (!parsed.ok) return reply({ error: parsed.error }, 400);
    const input = parsed.value;

    // Frete sempre recalculado no servidor.
    let shippingCents = 0;
    let shippingName = "Retirada na loja";
    if (input.delivery_type === "entrega") {
      let quote;
      try {
        quote = await quoteForCart(db, input.address!.cep, input.items);
      } catch (e) {
        if (e instanceof NotConfiguredError) return reply({ error: "Frete ainda não configurado." }, 503);
        console.error("[checkout] frete", e);
        return reply({ error: "Não foi possível calcular o frete agora. Tente de novo." }, 502);
      }
      const opt = quote.options.find((o) => o.service_id === input.shipping_service_id);
      if (!opt) return reply({ error: "Essa opção de frete não está mais disponível. Escolha o frete de novo." }, 422);
      shippingCents = opt.price_cents;
      shippingName = opt.name;
    }

    const a = input.address;
    const addressText = a
      ? `${a.rua}, ${a.numero}${a.complemento ? ` - ${a.complemento}` : ""} - ${a.bairro}, ${a.cidade}/${a.uf} - CEP ${a.cep}`
      : "";
    const pOrder = {
      customer_name: input.customer.name,
      customer_email: input.customer.email,
      customer_phone: input.customer.phone,
      customer_cpf: input.customer.cpf,
      delivery_type: input.delivery_type,
      payment_choice: input.payment_choice,
      shipping_cents: shippingCents,
      shipping_service: shippingName,
      shipping_service_id: input.shipping_service_id,
      shipping_cep: a?.cep ?? null,
      shipping_address: addressText,
      shipping_address_json: a,
    };
    const pItems = input.items.map((i) => ({ variant_id: i.variant_id, qty: i.qty }));

    const { data, error } = await db.rpc("create_order_reserving", { p_order: pOrder, p_items: pItems });
    if (error) {
      const pub = publicCheckoutError(error.message);
      if (!pub.known) console.error("[checkout] create_order_reserving", error);
      return reply({ error: pub.message }, pub.known ? 409 : 500);
    }
    const order = (Array.isArray(data) ? data[0] : data) as OrderRow;
    orderId = order.id;

    const { data: rows, error: itemsErr } = await db
      .from("order_items")
      .select("sku, product_name, color_name, size, qty, unit_price_cents")
      .eq("order_id", order.id);
    if (itemsErr) throw itemsErr;
    const items = (rows ?? []) as OrderItemRow[];

    const base = siteUrl();
    const tokenEnc = encodeURIComponent(order.public_token);
    const mpToken = env("MP_ACCESS_TOKEN");

    let preferenceId: string;
    let checkoutUrl: string;
    if (!mpConfigured) {
      preferenceId = `SIM-PREF-${order.order_number}`;
      checkoutUrl = `${base}/pedido.html?token=${tokenEnc}&simular=1`;
    } else {
      const body = buildPreferenceBody(order, items, { siteUrl: base, supabaseUrl: env("SUPABASE_URL") });
      const pref = await createPreference(mpToken, body);
      preferenceId = pref.id;
      checkoutUrl = pref.checkoutUrl;
    }
    const { error: upErr } = await db
      .from("orders").update({ mp_preference_id: preferenceId, mp_checkout_url: checkoutUrl }).eq("id", order.id);
    if (upErr) throw upErr;

    return reply({ order_number: order.order_number, public_token: order.public_token, checkout_url: checkoutUrl });
  } catch (e) {
    console.error("[checkout]", e);
    if (orderId) {
      // Devolve o estoque reservado: expira a reserva e roda a limpeza.
      try {
        await db.from("orders").update({ reserved_until: new Date(Date.now() - 1000).toISOString() }).eq("id", orderId);
        await db.rpc("release_expired_orders");
      } catch (e2) {
        console.error("[checkout] falha ao liberar reserva", e2);
      }
    }
    return reply({ error: "Não foi possível iniciar o pagamento agora. Tente de novo em instantes." }, 502);
  }
});
