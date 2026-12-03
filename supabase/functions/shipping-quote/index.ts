import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { env, NotConfiguredError } from "../_shared/env.ts";
import { serviceClient } from "../_shared/supabase.ts";
import { quoteForCart } from "../_shared/shipping.ts";
import { normalizeCep, validateItems } from "../_shared/validation.ts";

Deno.serve(async (req) => {
  const origins = env("ALLOWED_ORIGINS");
  const pre = handleOptions(req, origins);
  if (pre) return pre;
  const reply = (body: unknown, status = 200) => jsonResponse(req, origins, body, status);
  if (req.method !== "POST") return reply({ error: "Método não permitido." }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const cep = normalizeCep(body?.cep);
    if (!cep) return reply({ error: "CEP inválido." }, 400);
    const v = validateItems(body?.items);
    if (!v.items) return reply({ error: v.error }, 400);
    const result = await quoteForCart(serviceClient(), cep, v.items);
    if (result.options.length === 0) {
      return reply({ error: "Não encontramos frete para esse CEP. Fale com a loja pelo WhatsApp." }, 422);
    }
    return reply(result.simulated ? { options: result.options, simulated: true } : { options: result.options });
  } catch (e) {
    if (e instanceof NotConfiguredError) return reply({ error: "Frete ainda não configurado." }, 503);
    console.error("[shipping-quote]", e);
    return reply({ error: "Não foi possível calcular o frete agora. Tente de novo em instantes." }, 502);
  }
});
