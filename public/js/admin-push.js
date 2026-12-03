// PWA do admin: service worker, Web Push, Realtime de pedidos e som de aviso.
import { SUPABASE_URL, SUPABASE_ANON_KEY, VAPID_PUBLIC_KEY } from './config.js';
import { $, post, showToast } from './admin-core.js';

const SUPABASE_ON = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
const CLOUD_DB_KEY = 'cleo_modas_cloud_db_v1';

let audioCtx = null;
let realtimeChannel = null;
let storageHandler = null;

/** Libera o áudio no toque do login (navegadores só deixam tocar depois de um gesto). */
export function primeAudio() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch {
    // sem áudio
  }
}

/** Toca dois bips curtos. Precisa ter havido um toque na página (o login conta). */
export function playBeep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    [0, 0.18].forEach((delay, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = i === 0 ? 880 : 1175;
      gain.gain.setValueAtTime(0.0001, audioCtx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.25, audioCtx.currentTime + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + delay + 0.16);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(audioCtx.currentTime + delay);
      osc.stop(audioCtx.currentTime + delay + 0.18);
    });
  } catch {
    // sem áudio: segue sem som
  }
}

/** Avisa quando algum pedido mudar. Supabase: Realtime; demonstração: evento storage de outra aba. */
export async function startRealtime(onChange) {
  stopRealtime();
  if (SUPABASE_ON) {
    try {
      const { getSupabase } = await import('./supabase-api.js');
      const sb = await getSupabase();
      realtimeChannel = sb
        .channel('orders-admin')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => onChange())
        .subscribe();
    } catch {
      // sem Realtime: a lista ainda atualiza ao abrir a aba ou tocar em atualizar
    }
    return;
  }
  storageHandler = (e) => {
    if (e.key === CLOUD_DB_KEY) onChange();
  };
  window.addEventListener('storage', storageHandler);
}

export async function stopRealtime() {
  if (storageHandler) window.removeEventListener('storage', storageHandler);
  storageHandler = null;
  if (realtimeChannel) {
    try {
      const { getSupabase } = await import('./supabase-api.js');
      (await getSupabase()).removeChannel(realtimeChannel);
    } catch {
      // ignora
    }
    realtimeChannel = null;
  }
}

function urlBase64ToUint8Array(base64) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

async function registration() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    await navigator.serviceWorker.register('./sw.js');
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

async function saveSubscription(sub) {
  const json = sub.toJSON();
  await post('/api/admin/push-subscription', { endpoint: json.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth });
}

function setUi(status, { button = false, hint = '' } = {}) {
  $('pushStatus').textContent = status;
  $('pushBtn').hidden = !button;
  $('pushHint').textContent = hint;
  $('pushHint').hidden = !hint;
}

export async function refreshPushUi() {
  const iosHint = isIos() && !isStandalone() ? 'No iPhone, instale na tela de início primeiro: toque em Compartilhar e depois em "Adicionar à Tela de Início".' : '';
  if (!SUPABASE_ON || !VAPID_PUBLIC_KEY) {
    return setUi('Avisos indisponíveis neste modo (precisam do Supabase e da chave VAPID configurados).', { hint: iosHint });
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return setUi('Não suportado neste aparelho ou navegador.', { hint: iosHint });
  }
  if (Notification.permission === 'denied') {
    return setUi('Bloqueado: libere as notificações deste site nas configurações do navegador.', { hint: iosHint });
  }
  const reg = await registration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (sub && Notification.permission === 'granted') {
    saveSubscription(sub).catch(() => {});
    return setUi('Ativo neste aparelho: você recebe aviso a cada pedido pago.', { hint: iosHint });
  }
  setUi('Desativado neste aparelho.', { button: true, hint: iosHint });
}

async function enablePush() {
  const btn = $('pushBtn');
  btn.disabled = true;
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      showToast('Sem permissão, os avisos não foram ativados.');
      return;
    }
    const reg = await registration();
    if (!reg) throw new Error('Não consegui registrar o serviço de avisos.');
    const sub =
      (await reg.pushManager.getSubscription()) ||
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) }));
    await saveSubscription(sub);
    showToast('Avisos de pedido ativados.');
  } catch (err) {
    showToast(err.message || 'Não deu para ativar os avisos.');
  } finally {
    btn.disabled = false;
    refreshPushUi();
  }
}

export function initPush(onOpenOrders) {
  $('pushBtn').addEventListener('click', enablePush);
  if ('serviceWorker' in navigator) {
    registration();
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.type === 'open-orders') onOpenOrders();
    });
  }
  refreshPushUi();
}
