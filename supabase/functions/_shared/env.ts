export function env(name: string, fallback = ""): string {
  const v = Deno.env.get(name);
  return (v ?? "").trim() || fallback;
}

export function envFlag(name: string): boolean {
  return env(name).toLowerCase() === "true";
}

export function envInt(name: string, fallback: number): number {
  const n = Number(env(name));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function siteUrl(): string {
  return env("SITE_URL").replace(/\/$/, "");
}
