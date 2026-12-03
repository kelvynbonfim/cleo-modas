// CORS: ALLOWED_ORIGINS é uma lista separada por vírgula. Vazio NUNCA libera tudo: só http://localhost:* (desenvolvimento local).
const LOCALHOST_RE = /^http:\/\/localhost(:\d+)?$/;
export function allowedOrigins(raw: string | undefined | null): string[] {
  return (raw ?? "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
}

export function corsHeaders(req: Request, rawOrigins: string | undefined | null): Record<string, string> {
  const origins = allowedOrigins(rawOrigins);
  const origin = req.headers.get("origin") ?? "";
  const h: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  const allowed = origins.length === 0 ? LOCALHOST_RE.test(origin) : origins.includes(origin);
  if (allowed) h["Access-Control-Allow-Origin"] = origin;
  return h;
}

/** Resposta ao preflight OPTIONS, ou null se não for OPTIONS. */
export function handleOptions(req: Request, rawOrigins: string | undefined | null): Response | null {
  if (req.method !== "OPTIONS") return null;
  return new Response(null, { status: 204, headers: corsHeaders(req, rawOrigins) });
}

export function jsonResponse(
  req: Request,
  rawOrigins: string | undefined | null,
  body: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req, rawOrigins), "Content-Type": "application/json; charset=utf-8" },
  });
}
