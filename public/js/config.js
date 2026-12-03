// Configuração pública do Supabase. A chave anon é pública por design (a segurança vem do RLS).
// Enquanto estiver vazio, o site funciona em modo demonstração (localStorage).
export const SUPABASE_URL = 'https://inoxpxgihmrrkddaebyg.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_1810Y9A5NpKAhT26t44vPQ_HA6u0Gty';
// Chave pública VAPID (Web Push do painel admin). Gere o par com `npx web-push generate-vapid-keys`.
export const VAPID_PUBLIC_KEY = 'BJm_FrNW2Jll12sMyBgphKPNXcITD1-Qf_wCr7cewi2_J8fyEuPzt13T6SlGkIeC8kyW5n3pj0XgbVOQ1yto9UA';
