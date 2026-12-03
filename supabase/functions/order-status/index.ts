import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { env } from "../_shared/env.ts";
import { serviceClient } from "../_shared/supabase.ts";
import { isUuid } from "../_shared/validation.ts";

Deno.serve(async (req) => {
  const origins = env("ALLOWED_ORIGINS");
  const pre = handleOptions(req, origins);
  if (pre) return pre;
  const reply = (body: unknown, status = 200) => jsonResponse(req, origins, body, status);
  if (req.method !== "GET") return reply({ error: "Método não permitido." }, 405);
  try {
    const token = new URL(req.url).searchParams.get("token") ?? "";
    if (!isUuid(token)) return reply({ error: "Pedido não encontrado." }, 404);
    const db = serviceClient();
    const { data: order, error } = await db
      .from("orders")
      .select("id, order_number, status, delivery_type, payment_choice, subtotal_cents, discount_cents, shipping_cents, total_cents, shipping_service, tracking_code, reserved_until, created_at, mp_checkout_url")
      .eq("public_token", token)
      .maybeSingle();
    if (error) throw error;
    if (!order) return reply({ error: "Pedido não encontrado." }, 404);
    const { data: items, error: e2 } = await db
      .from("order_items")
      .select("product_name, color_name, size, qty, unit_price_cents")
      .eq("order_id", order.id);
    if (e2) throw e2;
    const { id: _id, mp_checkout_url, ...pub } = order;
    // Link de pagamento só enquanto dá para pagar.
    const payable = order.status === "aguardando_pagamento" && !!order.reserved_until &&
      new Date(order.reserved_until).getTime() > Date.now();
    return reply({ ...pub, items: items ?? [], ...(payable && mp_checkout_url ? { checkout_url: mp_checkout_url } : {}) });
  } catch (e) {
    console.error("[order-status]", e);
    return reply({ error: "Não foi possível consultar o pedido agora." }, 500);
  }
});
