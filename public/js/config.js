// Configuração pública do Supabase. A chave anon é pública por design (a segurança vem do RLS).
// Enquanto estiver vazio, o site funciona em modo demonstração (localStorage).
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';
// Chave pública VAPID (Web Push do painel admin). Gere o par com `npx web-push generate-vapid-keys`.
export const VAPID_PUBLIC_KEY = '';
