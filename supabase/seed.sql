-- Seed Inicial com Produtos Reais da Cleo Modas (@_cleomodas_)
-- Execute apos migrations/001_loja_online.sql no SQL Editor do Supabase (idempotente)

with inserted_products as (
  insert into public.products (slug, name, brand, category, description, price_cents, installments, image_url, featured, active, weight_g)
  values
    ('blusinha-colete-importado', 'Blusinha Colete Tecido Importado', 'Cléo Seleção', 'Feminino', 'Colete feminino em tecido importado com decote V e quatro botões frontais. Caimento estruturado disponível em 6 cores.', 6750, 4, '/assets/real/look-colete-marrom.jpg', true, true, 250),
    ('conjunto-feminino-plush', 'Conjunto Feminino Plush', 'Cléo Conforto', 'Feminino', 'Conjunto feminino em plush macio composto por casaco com capuz, zíper frontal e calça confortável.', 22790, 4, '/assets/real/look-plush-preto.jpg', true, true, 800),
    ('calca-moletom-wide-leg', 'Calça Moletom Wide Leg Flanelada', 'Cléo Casual', 'Feminino', 'Calça de moletom wide leg flanelada com cós anatômico, bolsos laterais e caimento amplo do P ao GG.', 10690, 4, '/assets/real/look-wideleg-preta.jpg', true, true, 600),
    ('camiseta-polo-algodao', 'Camiseta Masculina Pólo Algodão', 'Cléo Masculino', 'Masculino', 'Camiseta pólo masculina manga longa em algodão macio. Grade do P ao GG nas cores marrom, preta e azul-marinho.', 9750, 4, '/assets/real/look-polo-algodao.jpg', true, true, 300),
    ('calca-sarja-bolso-faca', 'Calça Sarja Bolso Faca', 'Cléo Masculino', 'Masculino', 'Calça masculina em sarja com bolso faca e numeração ampla do 38 ao 54 em cinco cores clássicas.', 16800, 4, '/assets/real/look-polo-sarja.jpg', true, true, 650),
    ('jaqueta-masculina-diametro', 'Jaqueta Masculina Diâmetro', 'Diâmetro', 'Masculino', 'Jaqueta masculina puffer Diâmetro com gola alta, zíper frontal e acabamento térmico para dias frios.', 27990, 4, '/assets/real/look-jaqueta-diametro.jpg', true, true, 900),
    ('camisa-polo-village', 'Camisa Polo Piquê Village', 'Village', 'Plus Size', 'Camisa polo em malha piquê com gola estruturada e opções tradicionais e plus size.', 9750, 4, '/assets/prod-polo-village.jpg', false, true, 300),
    ('bota-infantil-camin', 'Bota Infantil Feminina Camin', 'Camin', 'Infantil & Bebê', 'Bota infantil feminina marca Camin com zíper lateral, palmilha macia e solado antiderrapante do 21 ao 27.', 11490, 4, '/assets/prod-bota-camin.svg', true, true, 500)
  on conflict (slug) do nothing
  returning id, slug
)
insert into public.product_variants (product_id, sku, color_name, color_hex, size, stock_qty, min_stock_qty)
select p.id, v.sku, v.color_name, v.color_hex, v.size, v.stock_qty, v.min_stock_qty
from public.products p
join (
  values
    ('blusinha-colete-importado', 'CM-COL-MAR-P', 'Marrom', '#5A3825', 'P', 5, 2),
    ('blusinha-colete-importado', 'CM-COL-MAR-M', 'Marrom', '#5A3825', 'M', 7, 2),
    ('blusinha-colete-importado', 'CM-COL-MAR-G', 'Marrom', '#5A3825', 'G', 4, 2),
    ('blusinha-colete-importado', 'CM-COL-PRT-M', 'Preta', '#24201E', 'M', 6, 2),
    ('blusinha-colete-importado', 'CM-COL-PRT-G', 'Preta', '#24201E', 'G', 4, 2),
    ('blusinha-colete-importado', 'CM-COL-AZL-M', 'Azul Clara', '#9BBAD1', 'M', 3, 2),
    ('blusinha-colete-importado', 'CM-COL-AMA-P', 'Amarela Clara', '#EFE0A8', 'P', 3, 2),
    ('blusinha-colete-importado', 'CM-COL-BEG-M', 'Bege', '#D8C3A5', 'M', 5, 2),
    ('blusinha-colete-importado', 'CM-COL-CRE-GG', 'Creme', '#F4EDE1', 'GG', 2, 2),

    ('conjunto-feminino-plush', 'CM-PLU-PRT-P', 'Preto', '#23201F', 'P', 4, 2),
    ('conjunto-feminino-plush', 'CM-PLU-PRT-M', 'Preto', '#23201F', 'M', 6, 2),
    ('conjunto-feminino-plush', 'CM-PLU-PRT-G', 'Preto', '#23201F', 'G', 4, 2),
    ('conjunto-feminino-plush', 'CM-PLU-ROS-M', 'Rosa', '#D48FA0', 'M', 3, 2),
    ('conjunto-feminino-plush', 'CM-PLU-ROS-GG', 'Rosa', '#D48FA0', 'GG', 2, 2),

    ('calca-moletom-wide-leg', 'CM-MOL-PRT-P', 'Preta', '#23201F', 'P', 4, 2),
    ('calca-moletom-wide-leg', 'CM-MOL-PRT-M', 'Preta', '#23201F', 'M', 6, 2),
    ('calca-moletom-wide-leg', 'CM-MOL-PRT-G', 'Preta', '#23201F', 'G', 5, 2),
    ('calca-moletom-wide-leg', 'CM-MOL-TER-M', 'Terracota', '#A4573D', 'M', 4, 2),
    ('calca-moletom-wide-leg', 'CM-MOL-TER-GG', 'Terracota', '#A4573D', 'GG', 3, 2),

    ('camiseta-polo-algodao', 'CM-PAL-MAR-P', 'Marrom', '#6B3D2E', 'P', 4, 2),
    ('camiseta-polo-algodao', 'CM-PAL-MAR-M', 'Marrom', '#6B3D2E', 'M', 6, 2),
    ('camiseta-polo-algodao', 'CM-PAL-MAR-G', 'Marrom', '#6B3D2E', 'G', 5, 2),
    ('camiseta-polo-algodao', 'CM-PAL-PRT-M', 'Preta', '#22201F', 'M', 5, 2),
    ('camiseta-polo-algodao', 'CM-PAL-MRN-GG', 'Azul Marinho', '#24344D', 'GG', 3, 2),

    ('calca-sarja-bolso-faca', 'CM-SRJ-PRT-40', 'Preta', '#242120', '40', 4, 2),
    ('calca-sarja-bolso-faca', 'CM-SRJ-PRT-42', 'Preta', '#242120', '42', 6, 2),
    ('calca-sarja-bolso-faca', 'CM-SRJ-BEG-44', 'Bege', '#CBB799', '44', 5, 2),
    ('calca-sarja-bolso-faca', 'CM-SRJ-CNZ-46', 'Cinza Chumbo', '#4A4E52', '46', 4, 2),
    ('calca-sarja-bolso-faca', 'CM-SRJ-MUS-48', 'Verde Musgo', '#4A5643', '48', 3, 2),
    ('calca-sarja-bolso-faca', 'CM-SRJ-MRN-52', 'Azul Marinho', '#24344D', '52', 3, 2),

    ('jaqueta-masculina-diametro', 'CM-JAQ-PRT-P', 'Preta', '#22201F', 'P', 3, 2),
    ('jaqueta-masculina-diametro', 'CM-JAQ-PRT-M', 'Preta', '#22201F', 'M', 5, 2),
    ('jaqueta-masculina-diametro', 'CM-JAQ-PRT-G', 'Preta', '#22201F', 'G', 4, 2),
    ('jaqueta-masculina-diametro', 'CM-JAQ-PRT-GG', 'Preta', '#22201F', 'GG', 2, 2),

    ('camisa-polo-village', 'CM-POL-MRN-G1', 'Marinho', '#24344D', 'G1', 4, 2),
    ('camisa-polo-village', 'CM-POL-MRN-G2', 'Marinho', '#24344D', 'G2', 6, 2),
    ('camisa-polo-village', 'CM-POL-OFF-G3', 'Off-White', '#EFE9DF', 'G3', 3, 2),
    ('camisa-polo-village', 'CM-POL-CAF-G4', 'Café', '#4A3020', 'G4', 2, 2),

    ('bota-infantil-camin', 'CM-BOT-CAR-21', 'Caramelo', '#B67B52', '21', 3, 2),
    ('bota-infantil-camin', 'CM-BOT-CAR-23', 'Caramelo', '#B67B52', '23', 4, 2),
    ('bota-infantil-camin', 'CM-BOT-CAR-25', 'Caramelo', '#B67B52', '25', 3, 2),
    ('bota-infantil-camin', 'CM-BOT-OFF-24', 'Off-White', '#EFE8DC', '24', 2, 2),
    ('bota-infantil-camin', 'CM-BOT-OFF-27', 'Off-White', '#EFE8DC', '27', 3, 2)
) as v(slug, sku, color_name, color_hex, size, stock_qty, min_stock_qty)
on p.slug = v.slug
on conflict (sku) do nothing;
