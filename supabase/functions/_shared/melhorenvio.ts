import { env, envFlag, envInt, NotConfiguredError } from "./env.ts";

export interface ShippingOption { service_id: number; name: string; price_cents: number; days: number }
export interface QuoteResult { options: ShippingOption[]; simulated?: boolean }

export const ME_SERVICES = "1,2,17"; // 1 PAC, 2 SEDEX, 17 Mini Envios
type FetchFn = typeof fetch;

export function meBaseUrl(sandbox: boolean): string {
  return sandbox ? "https://sandbox.melhorenvio.com.br" : "https://melhorenvio.com.br";
}

export function simulatedOptions(): ShippingOption[] {
  return [
    { service_id: 1, name: "PAC", price_cents: 2500, days: 8 },
    { service_id: 2, name: "SEDEX", price_cents: 4000, days: 3 },
  ];
}

export interface QuoteConfig {
  token: string;
  /** Só com SIMULATION_ENABLED=true: sem token devolve preços falsos em vez de recusar. */
  simulation?: boolean;
  sandbox: boolean;
  originCep: string;
  boxW: number;
  boxH: number;
  boxL: number;
}

export function quoteConfigFromEnv(): QuoteConfig {
  return {
    token: env("MELHOR_ENVIO_TOKEN"),
    simulation: envFlag("SIMULATION_ENABLED"),
    sandbox: env("MELHOR_ENVIO_SANDBOX").toLowerCase() === "true",
    originCep: env("ORIGIN_CEP").replace(/\D/g, ""),
    boxW: envInt("BOX_W", 20),
    boxH: envInt("BOX_H", 10),
    boxL: envInt("BOX_L", 30),
  };
}

export function buildCalculateBody(cfg: QuoteConfig, destCep: string, totalWeightG: number) {
  return {
    from: { postal_code: cfg.originCep },
    to: { postal_code: destCep },
    package: {
      width: cfg.boxW,
      height: cfg.boxH,
      length: cfg.boxL,
      weight: Math.max(totalWeightG, 10) / 1000,
    },
    options: { receipt: false, own_hand: false },
    services: ME_SERVICES,
  };
}

/** Converte a resposta do Melhor Envio: descarta opções com erro/sem preço, preço em centavos. */
export function parseOptions(data: unknown): ShippingOption[] {
  if (!Array.isArray(data)) return [];
  const out: ShippingOption[] = [];
  for (const o of data as Record<string, any>[]) {
    if (!o || o.error) continue;
    const price = Number(o.custom_price ?? o.price);
    const id = Number(o.id);
    if (!Number.isFinite(price) || price < 0 || !Number.isInteger(id)) continue;
    const days = Number(o.custom_delivery_time ?? o.delivery_time);
    out.push({
      service_id: id,
      name: String(o.name ?? `Serviço ${id}`),
      price_cents: Math.round(price * 100),
      days: Number.isFinite(days) ? days : 0,
    });
  }
  return out.sort((a, b) => a.price_cents - b.price_cents);
}

export async function quoteMelhorEnvio(
  cfg: QuoteConfig,
  destCep: string,
  totalWeightG: number,
  fetchImpl: FetchFn = fetch,
): Promise<QuoteResult> {
  if (!cfg.token) {
    if (cfg.simulation) return { options: simulatedOptions(), simulated: true };
    throw new NotConfiguredError("frete");
  }
  if (cfg.originCep.length !== 8) throw new Error("CEP de origem (ORIGIN_CEP) não configurado.");
  const res = await fetchImpl(`${meBaseUrl(cfg.sandbox)}/api/v2/me/shipment/calculate`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": "Cleo Modas (loja online)",
    },
    body: JSON.stringify(buildCalculateBody(cfg, destCep, totalWeightG)),
  });
  if (!res.ok) throw new Error(`Melhor Envio respondeu ${res.status}.`);
  return { options: parseOptions(await res.json()) };
}
