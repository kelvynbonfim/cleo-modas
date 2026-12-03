import type { SupabaseClient } from "./supabase.ts";
import type { OrderItemRow, OrderRow } from "./mercadopago.ts";
import { env } from "./env.ts";

type FetchFn = typeof fetch;

export const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface Message { title: string; text: string; html: string; url: string }

export function buildPaidMessage(order: OrderRow, items: OrderItemRow[], adminUrl: string, semEstoque = false): Message {
  const title = semEstoque
    ? `Pedido ${order.order_number} pago SEM ESTOQUE`
    : `Novo pedido pago ${order.order_number}`;
  const lines = items.map((i) => `${i.qty}x ${i.product_name} (${i.color_name} / ${i.size})`);
  const text = [
    `${title} - ${brl(order.total_cents)}`,
    ...lines,
    semEstoque ? "Atenção: o pagamento caiu depois da reserva expirar e não há estoque. Faça o estorno manual." : "",
    adminUrl,
  ].filter(Boolean).join("\n");
  const html = `<h2>${esc(title)}</h2>
<p><strong>Total:</strong> ${esc(brl(order.total_cents))}</p>
<p><strong>Cliente:</strong> ${esc(order.customer_name)}</p>
<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
${semEstoque ? "<p><strong>Atenção:</strong> pagamento aprovado depois da reserva expirar e sem estoque. Faça o estorno manual.</p>" : ""}
<p><a href="${esc(adminUrl)}">Abrir o painel</a></p>`;
  return { title, text, html, url: adminUrl };
}

/** Aviso genérico ao dono (estorno, contestação, pagamento em pedido cancelado). */
export function buildAlertMessage(title: string, lines: string[], adminUrl: string): Message {
  const text = [title, ...lines, adminUrl].filter(Boolean).join("\n");
  const html = `<h2>${esc(title)}</h2>${lines.map((l) => `<p>${esc(l)}</p>`).join("")}
<p><a href="${esc(adminUrl)}">Abrir o painel</a></p>`;
  return { title, text, html, url: adminUrl };
}

export async function sendEmail(msg: Message, fetchImpl: FetchFn = fetch): Promise<boolean> {
  const key = env("RESEND_API_KEY"), to = env("STORE_EMAIL");
  if (!key || !to) return false;
  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env("RESEND_FROM", "Cléo Modas <onboarding@resend.dev>"),
      to: [to],
      subject: msg.title,
      html: msg.html,
      text: msg.text,
    }),
  });
  if (!res.ok) console.error("[notify] Resend respondeu", res.status);
  return res.ok;
}

export type PushSender = (
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
) => Promise<unknown>;

async function defaultPushSender(): Promise<PushSender | null> {
  const pub = env("VAPID_PUBLIC_KEY"), priv = env("VAPID_PRIVATE_KEY");
  if (!pub || !priv) return null;
  // @ts-ignore: web-push não traz tipos no import npm:
  const mod = await import("npm:web-push@3");
  const webpush = (mod as any).default ?? mod;
  webpush.setVapidDetails(env("VAPID_SUBJECT", "mailto:contato@example.com"), pub, priv);
  return (sub, payload) => webpush.sendNotification(sub, payload);
}

/** Envia para todas as inscrições; apaga as que voltam 404/410. Retorna quantas foram entregues. */
export async function sendPush(db: SupabaseClient, msg: Message, sender?: PushSender | null): Promise<number> {
  const send = sender === undefined ? await defaultPushSender() : sender;
  if (!send) return 0;
  const { data: subs, error } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth");
  if (error || !subs?.length) return 0;
  const payload = JSON.stringify({ title: msg.title, body: msg.text.split("\n").slice(0, 3).join("\n"), url: msg.url });
  let ok = 0;
  for (const s of subs as { id: string; endpoint: string; p256dh: string; auth: string }[]) {
    try {
      await send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number })?.statusCode;
      if (code === 404 || code === 410) await db.from("push_subscriptions").delete().eq("id", s.id);
      else console.error("[notify] push falhou", code ?? String(e));
    }
  }
  return ok;
}

/** Nunca lança: falha de aviso não pode quebrar o webhook. */
export async function notifyOrderPaid(
  db: SupabaseClient,
  order: OrderRow,
  items: OrderItemRow[],
  opts: { semEstoque?: boolean; fetchImpl?: FetchFn; pushSender?: PushSender | null } = {},
): Promise<void> {
  const base = env("SITE_URL").replace(/\/$/, "");
  const msg = buildPaidMessage(order, items, `${base}/admin.html`, opts.semEstoque);
  await deliver(db, msg, opts);
}

async function deliver(
  db: SupabaseClient,
  msg: Message,
  opts: { fetchImpl?: FetchFn; pushSender?: PushSender | null },
): Promise<void> {
  await Promise.allSettled([
    sendPush(db, msg, opts.pushSender).catch((e) => console.error("[notify] push", String(e))),
    sendEmail(msg, opts.fetchImpl).catch((e) => console.error("[notify] email", String(e))),
  ]);
}

/** Nunca lança. Avisa o dono por push e e-mail. */
export async function notifyAlert(
  db: SupabaseClient,
  title: string,
  lines: string[],
  opts: { fetchImpl?: FetchFn; pushSender?: PushSender | null } = {},
): Promise<void> {
  const base = env("SITE_URL").replace(/\/$/, "");
  await deliver(db, buildAlertMessage(title, lines, `${base}/admin.html`), opts);
}
