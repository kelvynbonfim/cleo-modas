/**
 * Mensagens do banco que o cliente pode ver. Qualquer outra coisa vira texto genérico
 * (o detalhe vai só para o log do servidor).
 */
export const GENERIC_CHECKOUT_ERROR = "Não foi possível fechar o pedido agora. Tente de novo em instantes.";

export function publicCheckoutError(message: string | null | undefined): { message: string; known: boolean } {
  const m = message ?? "";
  if (/Estoque insuficiente/i.test(m)) return { message: m, known: true };
  if (/indispon/i.test(m)) return { message: "Uma das peças do carrinho não está mais disponível.", known: true };
  if (/aguardando pagamento/i.test(m)) return { message: m, known: true };
  if (/limite/i.test(m)) return { message: m, known: true };
  return { message: GENERIC_CHECKOUT_ERROR, known: false };
}

/** Primeiro valor de x-forwarded-for (IP do cliente). */
export function clientIp(req: Request): string {
  const first = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim();
  return first || "desconhecido";
}
