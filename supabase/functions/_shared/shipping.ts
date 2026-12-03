import type { SupabaseClient } from "./supabase.ts";
import { type QuoteResult, quoteConfigFromEnv, quoteMelhorEnvio } from "./melhorenvio.ts";
import type { CartItem } from "./validation.ts";

/** Peso total (g) somando products.weight_g × qty. Lança erro com mensagem amigável se faltar variante. */
export async function totalWeightG(db: SupabaseClient, items: CartItem[]): Promise<number> {
  const { data, error } = await db
    .from("product_variants")
    .select("id, active, products(weight_g, active)")
    .in("id", items.map((i) => i.variant_id));
  if (error) throw new Error("Não foi possível consultar os produtos.");
  const byId = new Map((data ?? []).map((v: any) => [v.id as string, v]));
  let total = 0;
  for (const it of items) {
    const v: any = byId.get(it.variant_id);
    const p = Array.isArray(v?.products) ? v.products[0] : v?.products;
    if (!v || !v.active || !p?.active) throw new Error("Um dos produtos do carrinho não está mais disponível.");
    total += Number(p.weight_g ?? 300) * it.qty;
  }
  return total;
}

export async function quoteForCart(db: SupabaseClient, cep: string, items: CartItem[]): Promise<QuoteResult> {
  const weight = await totalWeightG(db, items);
  return quoteMelhorEnvio(quoteConfigFromEnv(), cep, weight);
}
