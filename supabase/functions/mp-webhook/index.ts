import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { env, envFlag } from "../_shared/env.ts";
import { serviceClient, type SupabaseClient } from "../_shared/supabase.ts";
import { fetchPayment, type OrderItemRow, type OrderRow, verifySignature } from "../_shared/mercadopago.ts";
import { notifyOrderPaid } from "../_shared/notify.ts";
import { isUuid } from "../_shared/validation.ts";

async function loadItems(db: SupabaseClient, orderId: string): Promise<OrderItemRow[]> {
  const { data } = await db
    .from("order_items")
    .select("sku, product_name, color_name, size, qty, unit_price_cents")
    .eq("order_id", orderId);
  return (data ?? []) as OrderItemRow[];
}

/** Marca como pago (idempotente) e avisa só na primeira vez. */
async function settle(db: SupabaseClient, order: OrderRow, paymentId: string): Promise<string> {
  if (order.status !== "aguardando_pagamento" && order.status !== "expirado") return order.status ?? "";
  const { data, error } = await db.rpc("mark_order_paid", { p_order_id: order.id, p_payment_id: paymentId });
  if (error) throw error;
  const paid = (Array.isArray(data) ? data[0] : data) as OrderRow;
  await notifyOrderPaid(db, paid ?? order, await loadItems(db, order.id), {
    semEstoque: paid?.status === "pago_sem_estoque",
  });
  return paid?.status ?? "pago";
}

Deno.serve(async (req) => {
  const origins = env("ALLOWED_ORIGINS");
  const pre = handleOptions(req, origins);
  if (pre) return pre;
  const reply = (body: unknown, status = 200) => jsonResponse(req, origins, body, status);
  const url = new URL(req.url);

  try {
    const db = serviceClient();

    // Modo simulado (sem Mercado Pago real).
    if (url.searchParams.get("simulate") === "1") {
      if (!envFlag("SIMULATION_ENABLED") || env("MP_ACCESS_TOKEN")) return reply({ error: "Simulação desativada." }, 403);
      const token = url.searchParams.get("token") ?? "";
      const result = url.searchParams.get("result");
      if (!isUuid(token) || (result !== "approve" && result !== "reject")) return reply({ error: "Parâmetros inválidos." }, 400);
      const { data: order } = await db.from("orders").select("*").eq("public_token", token).maybeSingle();
      if (!order) return reply({ error: "Pedido não encontrado." }, 404);
      if (result === "reject") return reply({ ok: true, result: "reject" });
      const status = await settle(db, order as OrderRow, `SIM-${order.order_number}`);
      return reply({ ok: true, result: "approve", status });
    }

    // Notificação real.
    if (req.method !== "POST") return reply({ received: true });
    const body = await req.json().catch(() => ({}));
    const dataId = String(url.searchParams.get("data.id") ?? body?.data?.id ?? "");
    const type = String(body?.type ?? url.searchParams.get("type") ?? url.searchParams.get("topic") ?? "");

    const okSig = await verifySignature(
      env("MP_WEBHOOK_SECRET"),
      req.headers.get("x-signature"),
      req.headers.get("x-request-id"),
      dataId,
    );
    if (!okSig) return reply({ error: "Assinatura inválida." }, 401);

    if (type !== "payment" || !dataId) return reply({ received: true });
    const mpToken = env("MP_ACCESS_TOKEN");
    if (!mpToken) return reply({ received: true });

    const payment = await fetchPayment(mpToken, dataId);
    if (!payment || !isUuid(payment.externalReference)) return reply({ received: true });

    const { data: order } = await db.from("orders").select("*").eq("id", payment.externalReference).maybeSingle();
    if (!order) return reply({ received: true });

    if (payment.status === "approved") {
      if (Math.abs(payment.amountCents - (order as OrderRow).total_cents) > 1) {
        console.error("[mp-webhook] valor divergente", order.order_number, payment.amountCents, order.total_cents);
        return reply({ received: true });
      }
      await settle(db, order as OrderRow, payment.id);
    } else {
      // Recusado/cancelado/pendente: só registra. A expiração da reserva devolve o estoque.
      console.log("[mp-webhook]", order.order_number, "pagamento", payment.status);
    }
    return reply({ received: true });
  } catch (e) {
    console.error("[mp-webhook]", e);
    // 500 faz o MP reenviar, o que é desejável para falha transitória (ex.: banco fora do ar).
    return reply({ error: "Erro ao processar." }, 500);
  }
});
