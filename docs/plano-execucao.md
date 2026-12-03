# Loja online Cléo Modas: plano de execução

Decisões de produto: `C:\Users\Kekel\Documents\Cleo Modas\PLANO-LOJA-ONLINE.md`.
Branch de trabalho: `loja-online`. O `main` publica no GitHub Pages, então nada entra no `main` antes de testar.

## Arquitetura

- **Site** continua estático em `public/` (GitHub Pages).
- **Supabase** substitui o servidor Express:
  - Postgres com RLS.
  - Auth (login do admin por e-mail e senha).
  - Storage (fotos).
  - Edge Functions (Deno/TypeScript) para o que exige segredo: Mercado Pago, Melhor Envio e e-mail.
- `server/` (Express) fica como legado. Ninguém mexe nele. Será removido quando a nova versão estiver no ar.
- O frontend continua chamando `apiRequest(path, options)` de `public/js/demo-api.js`. O roteador escolhe o modo:
  1. `public/js/config.js` com `SUPABASE_URL` e `SUPABASE_ANON_KEY` preenchidos → modo **supabase** (`public/js/supabase-api.js`, novo).
  2. Senão → modo demo (localStorage), como hoje. O site no ar continua funcionando até a configuração existir.
- O supabase-js vem por ESM do CDN (`https://esm.sh/@supabase/supabase-js@2`), sem build.

## Contratos (todas as tarefas obedecem)

### Banco: `supabase/migrations/001_loja_online.sql`

Parte do `supabase/schema.sql` atual e acrescenta:

- `products`:
  - `weight_g int not null default 300`.
  - `images text[] not null default '{}'`, que é a galeria. `image_url` continua sendo a capa.
- `product_variants`: sem mudança de colunas.
- `orders`:
  - `reserved_until timestamptz`.
  - `payment_choice text check in ('pix','cartao')`.
  - `public_token uuid default gen_random_uuid()`, para o link "acompanhar pedido".
  - `shipping_service text`, `shipping_service_id int`, `tracking_code text default ''` e `shipping_cep text`.
  - Endereço estruturado em `shipping_address_json jsonb`, com `cep`, `rua`, `numero`, `complemento`, `bairro`, `cidade` e `uf`.
  - Status novos: `expirado` e `pago_sem_estoque`.
- `admins(user_id uuid pk references auth.users)` e a função `is_admin()`, `security definer` e `stable`.
- `push_subscriptions(id, user_id, endpoint unique, p256dh, auth, created_at)`.
- RLS ligado em todas as tabelas:
  - **anon**: `select` em `products` e `product_variants` com `active = true`. Nada mais.
  - **admin** (`is_admin()`): tudo.
  - Pedidos são criados só pela Edge Function, com a service role.
- Bucket `produtos` no Storage: leitura pública, escrita só para admin.
- RPCs `security definer`:
  - `create_order_reserving(p_order jsonb, p_items jsonb) returns orders`.
    - Numa transação, valida as variantes e calcula os preços **no banco**.
    - Baixa o estoque com `decrement_variant_stock` e grava `stock_movements` com `reason 'venda_online'`.
    - Cria o pedido `aguardando_pagamento` com `reserved_until = now() + 30 min`.
    - Pix aplica 5% de desconto sobre o subtotal, em `discount_cents`.
    - Falta de estoque gera erro claro com o nome da peça e o tamanho.
  - `release_expired_orders() returns int`: pedidos `aguardando_pagamento` com `reserved_until < now()` passam a `expirado`, o estoque volta e o movimento é gravado com `reason 'estorno_cancelamento'`. É agendado com `pg_cron` a cada 5 min.
  - `mark_order_paid(p_order_id uuid, p_payment_id text) returns orders`. É idempotente.
    - Se o pedido estava `expirado`, tenta baixar o estoque de novo. Se não tiver estoque, o status vira `pago_sem_estoque`, para estorno manual.
  - `register_counter_sale(p_variant_id uuid, p_qty int)` (só admin): o botão **"vendi 1 na loja"**. Baixa o estoque e grava `reason 'venda_balcao'`.
  - `adjust_stock(p_variant_id uuid, p_delta int, p_reason text, p_notes text)` (só admin).

### Edge Functions: `supabase/functions/`

Todas respondem JSON e aceitam CORS das origens em `ALLOWED_ORIGINS`.

| Função | Entrada | Saída |
|---|---|---|
| `shipping-quote` | `{ cep, items:[{variant_id, qty}] }` | `{ options:[{ service_id, name, price_cents, days }] }` |
| `checkout` | `{ customer:{name, email, phone, cpf}, address:{cep, rua, numero, complemento, bairro, cidade, uf} \| null, delivery_type:'entrega'\|'retirada', shipping_service_id, payment_choice:'pix'\|'cartao', items:[{variant_id, qty}] }` | `{ order_number, public_token, checkout_url }` |
| `mp-webhook` | notificação do Mercado Pago | `200` |
| `order-status` | `?token=<public_token>` | número, status, itens, total e rastreio. Sem CPF nem endereço completo. |

- **shipping-quote**:
  - Chama a API de cálculo do Melhor Envio, só com os serviços dos Correios (`1` PAC, `2` SEDEX, `17` Mini Envios).
  - O peso vem de `products.weight_g × qty`.
  - Usa uma caixa padrão de 30×20×10 cm, configurável por env.
  - CEP de origem em `ORIGIN_CEP`.
- **checkout**:
  - Recalcula o frete no servidor e não confia no valor do cliente.
  - Chama `create_order_reserving` e cria a preferência no Mercado Pago Checkout Pro:
    - `external_reference = order.id`.
    - `notification_url` = URL do `mp-webhook`.
    - `back_urls` = `${SITE_URL}/pedido.html?token=...`.
    - Expira em 30 min.
  - **Pix**: exclui cartões e boleto (`excluded_payment_types`).
  - **Cartão**: exclui Pix e boleto, com `installments = 12`.
  - Até 4x sem juros: a configuração de parcelas sem juros fica na conta do Mercado Pago (pendência da tia). No código, só o máximo de 12.
- **mp-webhook**:
  - Valida a assinatura `x-signature` com `MP_WEBHOOK_SECRET` e busca o pagamento na API.
  - Pagamento aprovado chama `mark_order_paid` e depois avisa: Web Push para todas as `push_subscriptions` e e-mail via Resend para `STORE_EMAIL`.
  - Pagamento recusado ou cancelado com o pedido ainda aguardando: só registra, porque a expiração devolve o estoque.
- **Modo simulado**: sem `MP_ACCESS_TOKEN`, o `checkout` devolve `checkout_url` = `${SITE_URL}/pedido.html?token=...&simular=1`, e a página oferece "aprovar" e "recusar" chamando o `mp-webhook` com `?simulate=1`. Isso só é aceito quando `SIMULATION_ENABLED=true`. Sem `SIMULATION_ENABLED=true`, o `checkout` sem `MP_ACCESS_TOKEN` responde 503 "Pagamento ainda não configurado.", e `shipping-quote`/`checkout` sem `MELHOR_ENVIO_TOKEN` respondem 503 "Frete ainda não configurado." (o frete falso também só existe com a simulação ligada).
- **Sem token do Melhor Envio**: o `shipping-quote` devolve preços fixos de teste (PAC R$ 25 em 8 dias e SEDEX R$ 40 em 3 dias), com `simulated: true`.

Segredos (env das functions, nunca em `public/`):

- `SUPABASE_SERVICE_ROLE_KEY`.
- `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET`.
- `MELHOR_ENVIO_TOKEN` e `MELHOR_ENVIO_SANDBOX`.
- `ORIGIN_CEP`.
- `RESEND_API_KEY` e `STORE_EMAIL`.
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`.
- `SITE_URL`, `ALLOWED_ORIGINS` e `SIMULATION_ENABLED`.

### Frontend

- `public/js/config.js`: `export const SUPABASE_URL = ''` e `export const SUPABASE_ANON_KEY = ''`. A chave anon é pública por design.
- `public/js/supabase-api.js`:
  - Implementa as mesmas rotas que `store.js` e `admin.js` já usam, com as mesmas formas de resposta. O `demo-api.js` delega para ele quando há configuração.
  - Login do admin: e-mail e senha pelo Supabase Auth. Remover a senha fixa `cleo1982` do código público.
- **Checkout** (`index.html` e `store.js`):
  - Campos: nome, e-mail, WhatsApp, CPF (com validação de dígito) e CEP.
  - O CEP preenche o endereço pelo ViaCEP e busca as opções de frete.
  - Escolha entre Pix (mostrando o valor com 5% de desconto) e cartão (até 4x sem juros).
  - Retirada na loja fica como opção grátis.
- **`public/pedido.html`** (nova): acompanhar o pedido pelo token, com status, itens e rastreio. Ali fica também o modo simulado.
- **Admin** (`admin.html` e `admin.js`), mobile primeiro:
  - Cadastro rápido pelo celular:
    - Foto pela câmera (`<input type=file accept=image/* capture=environment>`), redimensionada no navegador para 1200px webp e enviada ao bucket `produtos`.
    - Nome, categoria, preço e peso.
    - Grade em tabela de tamanho × cor com a quantidade em cada célula.
  - Editar produto e variantes, e desativar produto.
  - Botão **"vendi 1 na loja"** em cada variante.
  - Aba **Pedidos online**: "para separar", "enviado" e "entregue", com o campo de rastreio e um link para o WhatsApp da cliente.
  - PWA: `manifest.webmanifest` e um service worker só com Web Push. Botão "ativar avisos de pedido" grava em `push_subscriptions`.
- **Páginas**: `trocas.html` (política decidida), `privacidade.html` (LGPD, dados do pedido) e `frete.html`, com links no rodapé. O crédito keks no rodapé de todas as páginas fica intacto.
- **Guia de fotos**: `docs/guia-fotos.md` para a funcionária, com uma página.

## Tarefas

| # | Tarefa | Arquivos | Depende | Executor |
|---|---|---|---|---|
| T1 | Migração SQL, RLS, RPCs, bucket e cron, com testes SQL | `supabase/migrations/`, `supabase/tests/` | — | sonnet médio |
| T2 | Edge Functions + `_shared` + testes Deno com fetch mockado | `supabase/functions/` | contrato | sonnet médio |
| T3 | `config.js`, `supabase-api.js`, roteamento no `demo-api.js`, checkout novo, `pedido.html` | `public/js/*`, `public/index.html`, `public/pedido.html`, `public/css/store.css` | contrato | sonnet médio |
| T4 | Admin: login Supabase, cadastro pelo celular, grade, editar, "vendi 1", aba de pedidos, PWA e push | `public/admin.html`, `public/js/admin*.js`, `public/css/admin.css`, `public/sw.js`, `public/manifest.webmanifest` | T3 (adaptador) | sonnet médio |
| T5 | Páginas de política, guia de fotos, links no rodapé | `public/trocas.html`, `public/privacidade.html`, `public/frete.html`, `docs/guia-fotos.md` | — | sonnet baixo |
| T6 | Revisão final e teste ponta a ponta num projeto Supabase de teste | — | todas | orchestrator |

T1, T2, T3 e T5 rodam ao mesmo tempo porque não tocam os mesmos arquivos. A T4 começa depois da T3. Os executores não fazem commit: o orchestrator revisa e commita na branch `loja-online`.

## Configuração do projeto hospedado

- Desligar o cadastro aberto no Dashboard: Authentication → Providers → Email → "Allow new users to sign up" desligado (o `config.toml` já traz `enable_signup = false` para o CLI/local).
- Definir `ALLOWED_ORIGINS` e `SITE_URL` nos secrets das Edge Functions. Os dois são obrigatórios: `ALLOWED_ORIGINS` vazio não libera `*`, só `http://localhost:*` (desenvolvimento local).
- Em produção, deixar `SIMULATION_ENABLED` vazio ou `false`, e definir `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` e `MELHOR_ENVIO_TOKEN`.
