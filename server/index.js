import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import { fileURLToPath } from 'node:url';
import {
  addVariant,
  adjustVariantStock,
  attachOrderPaymentMeta,
  createOrder,
  createProduct,
  getDashboardSummary,
  getOrderById,
  getProductById,
  getStorageMode,
  listOrders,
  listProducts,
  listStockMovements,
  updateOrderStatus,
  updateProduct,
  updateVariant
} from './db/repository.js';
import {
  createCheckoutPreference,
  fetchPaymentDetails,
  isMercadoPagoConfigured
} from './services/mercadopago.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const UPLOADS_DIR = path.join(PUBLIC_DIR, 'assets', 'uploads');

const app = express();
const PORT = Number(process.env.PORT || 3040);
const ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || 'cleo1982').trim();
const activeAdminTokens = new Set();

app.use(cors());
app.use(express.json({ limit: '6mb' }));
app.use(express.static(PUBLIC_DIR));

function getBaseUrl(req) {
  const configured = (process.env.APP_URL || '').trim();
  if (configured) return configured.replace(/\/+$/, '');
  return `${req.protocol}://${req.get('host')}`;
}

function requireAdmin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token || !activeAdminTokens.has(token)) {
    return res.status(401).json({ error: 'Sessão administrativa expirada ou não autorizada.' });
  }
  return next();
}

// --- ROTAS PUBLICAS ---

app.get('/api/config/status', (req, res) => {
  res.json({
    storage_mode: getStorageMode(),
    mercadopago_configured: isMercadoPagoConfigured(),
    store_name: 'Cléo Modas',
    whatsapp_phone: '5511969300591',
    shipping_flat_cents: 1500
  });
});

app.get('/api/products', async (req, res) => {
  try {
    const products = await listProducts({
      category: req.query.category || '',
      search: req.query.search || '',
      featured: req.query.featured === 'true'
    });
    res.json({ products });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Erro ao carregar produtos.' });
  }
});

app.get('/api/products/:id', async (req, res) => {
  try {
    const product = await getProductById(req.params.id);
    if (!product) return res.status(404).json({ error: 'Produto não encontrado.' });
    res.json({ product });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Erro ao carregar produto.' });
  }
});

app.post('/api/orders', async (req, res) => {
  try {
    const order = await createOrder({ ...req.body, channel: 'online' });
    const baseUrl = getBaseUrl(req);
    const mpResult = await createCheckoutPreference({
      order,
      items: order.items,
      baseUrl
    });
    const updatedOrder = await attachOrderPaymentMeta(order.id, {
      mp_preference_id: mpResult.preferenceId
    });
    res.status(201).json({
      order: updatedOrder,
      checkout_url: mpResult.checkoutUrl,
      simulated_payment: mpResult.simulated
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Não foi possível criar o pedido.' });
  }
});

app.get('/api/orders/:id', async (req, res) => {
  try {
    const order = await getOrderById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
    res.json({ order });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Erro ao consultar pedido.' });
  }
});

app.post('/api/orders/:id/simulate-payment', async (req, res) => {
  if (isMercadoPagoConfigured()) {
    return res.status(403).json({ error: 'Simulação desativada quando o Mercado Pago real está ativo.' });
  }
  try {
    const outcome = req.body?.outcome === 'cancel' ? 'cancelado' : 'pago';
    const paymentMethod = String(req.body?.payment_method || 'mercadopago_sim').trim();
    const result = await updateOrderStatus(req.params.id, outcome, {
      mp_payment_id: `SIM-PAY-${Date.now().toString().slice(-6)}`,
      payment_method: paymentMethod
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Falha na simulação de pagamento.' });
  }
});

app.post('/api/webhooks/mercadopago', async (req, res) => {
  try {
    const topic = req.body?.type || req.query?.topic || '';
    const paymentId = req.body?.data?.id || req.query?.id || '';
    if ((topic === 'payment' || req.body?.action?.startsWith('payment.')) && paymentId) {
      const details = await fetchPaymentDetails(paymentId);
      if (details?.externalReference) {
        if (details.status === 'approved') {
          await updateOrderStatus(details.externalReference, 'pago', {
            mp_payment_id: details.paymentId,
            payment_method: details.paymentMethodId
          });
        } else if (['rejected', 'cancelled', 'refunded', 'charged_back'].includes(details.status)) {
          await updateOrderStatus(details.externalReference, 'cancelado', {
            mp_payment_id: details.paymentId,
            payment_method: details.paymentMethodId
          });
        }
      }
    }
    res.status(200).json({ received: true });
  } catch (err) {
    console.error('[Webhook MP]', err.message);
    res.status(200).json({ received: true });
  }
});

// --- ROTAS ADMIN & PDV ---

app.post('/api/admin/login', (req, res) => {
  const password = String(req.body?.password || '');
  if (password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Senha incorreta.' });
  }
  const token = crypto.randomBytes(24).toString('hex');
  activeAdminTokens.add(token);
  res.json({ token });
});

app.get('/api/admin/dashboard', requireAdmin, async (req, res) => {
  try {
    const summary = await getDashboardSummary();
    res.json({
      ...summary,
      storage_mode: getStorageMode(),
      mercadopago_configured: isMercadoPagoConfigured()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/products', requireAdmin, async (req, res) => {
  try {
    const products = await listProducts({ includeInactive: true, search: req.query.search || '' });
    res.json({ products });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/products', requireAdmin, async (req, res) => {
  try {
    const product = await createProduct(req.body);
    res.status(201).json({ product });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/admin/products/:id', requireAdmin, async (req, res) => {
  try {
    const product = await updateProduct(req.params.id, req.body);
    res.json({ product });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/products/:id/variants', requireAdmin, async (req, res) => {
  try {
    const variant = await addVariant(req.params.id, req.body);
    res.status(201).json({ variant });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/admin/variants/:variantId', requireAdmin, async (req, res) => {
  try {
    const variant = await updateVariant(req.params.variantId, req.body);
    res.json({ variant });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/variants/:variantId/stock', requireAdmin, async (req, res) => {
  try {
    const result = await adjustVariantStock(req.params.variantId, {
      delta: req.body?.delta,
      reason: req.body?.reason || (Number(req.body?.delta) > 0 ? 'reposicao' : 'ajuste_manual'),
      notes: req.body?.notes || '',
      referenceId: 'PAINEL-ADMIN'
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/upload-image', requireAdmin, (req, res) => {
  try {
    const dataUrl = String(req.body?.dataUrl || '');
    const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return res.status(400).json({ error: 'Formato inválido. Envie JPG, PNG ou WEBP.' });
    }
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 4 * 1024 * 1024) {
      return res.status(400).json({ error: 'Imagem excede o limite de 4 MB.' });
    }
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const filename = `peca-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
    res.status(201).json({ image_url: `/assets/uploads/${filename}` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/pos-sale', requireAdmin, async (req, res) => {
  try {
    const order = await createOrder({
      ...req.body,
      channel: 'balcao',
      delivery_type: 'retirada',
      customer_name: req.body?.customer_name || 'Cliente Balcão'
    });
    res.status(201).json({ order });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/admin/orders', requireAdmin, async (req, res) => {
  try {
    const orders = await listOrders({
      status: req.query.status || '',
      channel: req.query.channel || ''
    });
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/admin/orders/:id/status', requireAdmin, async (req, res) => {
  try {
    const result = await updateOrderStatus(req.params.id, req.body?.status);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/admin/movements', requireAdmin, async (req, res) => {
  try {
    const movements = await listStockMovements(Number(req.query.limit || 60));
    res.json({ movements });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
});

app.listen(PORT, () => {
  console.log(`Cléo Modas rodando em http://localhost:${PORT} (Banco: ${getStorageMode()}, MP: ${isMercadoPagoConfigured() ? 'Real' : 'Simulação'})`);
});
