import { MercadoPagoConfig, Preference, Payment } from 'mercadopago';

function getMpClient() {
  const accessToken = (process.env.MP_ACCESS_TOKEN || '').trim();
  if (!accessToken) return null;
  return new MercadoPagoConfig({ accessToken });
}

export function isMercadoPagoConfigured() {
  return Boolean((process.env.MP_ACCESS_TOKEN || '').trim());
}

/**
 * Cria preferencia Checkout Pro no Mercado Pago ou retorna link de simulacao local.
 */
export async function createCheckoutPreference({ order, items, baseUrl }) {
  const client = getMpClient();
  if (!client) {
    return {
      simulated: true,
      preferenceId: `SIM-PREF-${order.order_number}`,
      checkoutUrl: `${baseUrl}/?checkout_sim=${encodeURIComponent(order.id)}`
    };
  }

  const preference = new Preference(client);
  const mpItems = items.map((item) => ({
    id: item.sku,
    title: `${item.product_name} (${item.color_name} / ${item.size})`,
    quantity: item.qty,
    currency_id: 'BRL',
    unit_price: Number((item.unit_price_cents / 100).toFixed(2))
  }));

  if (order.shipping_cents > 0) {
    mpItems.push({
      id: 'FRETE',
      title: 'Entrega Cléo Modas',
      quantity: 1,
      currency_id: 'BRL',
      unit_price: Number((order.shipping_cents / 100).toFixed(2))
    });
  }

  const body = {
    items: mpItems,
    payer: {
      name: order.customer_name,
      email: order.customer_email || 'cliente@cleomodas.com.br'
    },
    external_reference: order.id,
    statement_descriptor: 'CLEO MODAS',
    back_urls: {
      success: `${baseUrl}/?mp_status=approved&order=${encodeURIComponent(order.id)}`,
      pending: `${baseUrl}/?mp_status=pending&order=${encodeURIComponent(order.id)}`,
      failure: `${baseUrl}/?mp_status=failure&order=${encodeURIComponent(order.id)}`
    },
    auto_return: 'approved',
    notification_url: `${baseUrl}/api/webhooks/mercadopago`
  };

  const result = await preference.create({ body });
  return {
    simulated: false,
    preferenceId: result.id,
    checkoutUrl: result.init_point || result.sandbox_init_point
  };
}

/**
 * Consulta status atualizado de um pagamento no Mercado Pago para processar webhook.
 */
export async function fetchPaymentDetails(paymentId) {
  const client = getMpClient();
  if (!client) return null;
  const payment = new Payment(client);
  const data = await payment.get({ id: paymentId });
  return {
    paymentId: String(data.id),
    status: data.status,
    externalReference: data.external_reference,
    paymentMethodId: data.payment_method_id || 'mercadopago'
  };
}
