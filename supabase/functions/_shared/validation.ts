export function onlyDigits(v: unknown): string {
  return String(v ?? "").replace(/\D/g, "");
}

export function isValidCpf(value: unknown): boolean {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
}

/** Devolve 8 dígitos ou null. */
export function normalizeCep(value: unknown): string | null {
  const cep = onlyDigits(value);
  return cep.length === 8 ? cep : null;
}

export function isValidEmail(value: unknown): boolean {
  const s = String(value ?? "").trim();
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

export interface CartItem { variant_id: string; qty: number }

export function validateItems(raw: unknown): { items?: CartItem[]; error?: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { error: "O carrinho está vazio." };
  if (raw.length > 50) return { error: "Carrinho com itens demais." };
  const merged = new Map<string, number>();
  for (const it of raw) {
    const id = (it as { variant_id?: unknown })?.variant_id;
    const qty = Number((it as { qty?: unknown })?.qty);
    if (!isUuid(id)) return { error: "Item inválido no carrinho." };
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) return { error: "Quantidade inválida no carrinho." };
    merged.set(id, (merged.get(id) ?? 0) + qty);
  }
  return { items: [...merged].map(([variant_id, qty]) => ({ variant_id, qty })) };
}

const UFS = new Set(
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "),
);

export interface Customer { name: string; email: string; phone: string; cpf: string }
export interface Address {
  cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string;
}
export interface CheckoutInput {
  customer: Customer;
  address: Address | null;
  delivery_type: "entrega" | "retirada";
  shipping_service_id: number | null;
  payment_choice: "pix" | "cartao";
  items: CartItem[];
}

const str = (v: unknown, max = 120) => String(v ?? "").trim().slice(0, max);

export function validateCheckout(body: unknown): { ok: true; value: CheckoutInput } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, any>;
  const c = (b.customer ?? {}) as Record<string, unknown>;

  const name = str(c.name);
  if (name.length < 3 || !name.includes(" ")) return { ok: false, error: "Informe seu nome completo." };
  const email = str(c.email, 254).toLowerCase();
  if (!isValidEmail(email)) return { ok: false, error: "E-mail inválido." };
  const phone = onlyDigits(c.phone);
  if (phone.length < 10 || phone.length > 13) return { ok: false, error: "WhatsApp inválido. Informe DDD e número." };
  const cpf = onlyDigits(c.cpf);
  if (!isValidCpf(cpf)) return { ok: false, error: "CPF inválido. Confira os números." };

  const delivery_type = b.delivery_type;
  if (delivery_type !== "entrega" && delivery_type !== "retirada") {
    return { ok: false, error: "Escolha entrega ou retirada na loja." };
  }
  const payment_choice = b.payment_choice;
  if (payment_choice !== "pix" && payment_choice !== "cartao") {
    return { ok: false, error: "Escolha Pix ou cartão." };
  }

  const it = validateItems(b.items);
  if (!it.items) return { ok: false, error: it.error! };

  let address: Address | null = null;
  let shipping_service_id: number | null = null;
  if (delivery_type === "entrega") {
    const a = (b.address ?? {}) as Record<string, unknown>;
    const cep = normalizeCep(a.cep);
    if (!cep) return { ok: false, error: "CEP inválido." };
    const rua = str(a.rua), numero = str(a.numero, 20), bairro = str(a.bairro);
    const cidade = str(a.cidade), uf = str(a.uf, 2).toUpperCase();
    if (!rua) return { ok: false, error: "Informe a rua." };
    if (!numero) return { ok: false, error: "Informe o número do endereço." };
    if (!bairro) return { ok: false, error: "Informe o bairro." };
    if (!cidade) return { ok: false, error: "Informe a cidade." };
    if (!UFS.has(uf)) return { ok: false, error: "Estado (UF) inválido." };
    address = { cep, rua, numero, complemento: str(a.complemento, 60), bairro, cidade, uf };
    const sid = Number(b.shipping_service_id);
    if (!Number.isInteger(sid) || sid <= 0) return { ok: false, error: "Escolha uma opção de frete." };
    shipping_service_id = sid;
  }

  return {
    ok: true,
    value: {
      customer: { name, email, phone, cpf },
      address,
      delivery_type,
      shipping_service_id,
      payment_choice,
      items: it.items,
    },
  };
}
