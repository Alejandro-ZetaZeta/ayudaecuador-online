/**
 * Avisa por WhatsApp al equipo cuando llega un pedido de ayuda. Usa la API oficial de Meta con una plantilla aprobada.
 * El aviso solo lleva cuántos pedidos hay y en qué provincias: nunca nombres, teléfonos, detalles ni lugares exactos.
 */
export type NoticesState = 'apagados' | 'sin_probar' | 'activos' | 'con_fallas';

/** El primero sale enseguida; los siguientes se juntan, para no llenar el teléfono ni gastar de más. */
const PAUSE_MS = Math.max(1000, (Number(process.env.WHATSAPP_NOTIFY_MINUTES) || 5) * 60_000);
const MAX_PEOPLE = 20;

const env = (name: string) => process.env[name]?.trim() || '';
const people = [...new Set(env('WHATSAPP_NOTIFY_TO').split(',').map((n) => n.replace(/\D/g, '')).filter((n) => n.length >= 8 && n.length <= 15))]
  .slice(0, MAX_PEOPLE);
const token = env('WHATSAPP_TOKEN');
const phoneId = env('WHATSAPP_PHONE_NUMBER_ID');
const enabled = Boolean(token && /^\d+$/.test(phoneId) && people.length);
const url = `${env('WHATSAPP_API_URL') || 'https://graph.facebook.com/v23.0'}/${phoneId}/messages`;

if (!enabled && (token || phoneId || people.length)) {
  console.warn('[avisos] WhatsApp está a medio configurar: faltan WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID o WHATSAPP_NOTIFY_TO. No se enviarán avisos.');
}

let waiting: string[] = [];
let timer: NodeJS.Timeout | null = null;
let lastTry = 0;
let failing: boolean | null = null;

export const noticesState = (): NoticesState => (!enabled ? 'apagados' : failing === null ? 'sin_probar' : failing ? 'con_fallas' : 'activos');

export function noticeHelpRequest(province: string): void {
  if (!enabled) return;
  waiting.push(province || 'Sin provincia');
  schedule();
}

function schedule(): void {
  if (timer || !waiting.length) return;
  timer = setTimeout(() => {
    void flush().finally(() => {
      timer = null;
      schedule();
    });
  }, Math.max(0, lastTry + PAUSE_MS - Date.now()));
  timer.unref();
}

async function flush(): Promise<void> {
  lastTry = Date.now();
  const batch = waiting;
  waiting = [];
  const places = [...new Set(batch)];
  const where = places.length > 4 ? `${places.slice(0, 4).join(', ')} y otras` : places.join(', ');
  const sent = await Promise.all(people.map((to) => send(to, [String(batch.length), where])));
  failing = sent.includes(false);
  // Si no le llegó a nadie, se junta con lo próximo y se vuelve a intentar.
  if (!sent.includes(true)) waiting = [...batch, ...waiting].slice(-1000);
}

async function send(to: string, values: string[]): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'template',
        template: {
          name: env('WHATSAPP_TEMPLATE') || 'pedido_de_ayuda',
          language: { code: env('WHATSAPP_TEMPLATE_LANG') || 'es' },
          components: [{ type: 'body', parameters: values.map((text) => ({ type: 'text', text })) }],
        },
      }),
    });
    if (res.ok) {
      await res.body?.cancel();
      return true;
    }
    const body = await res.json().catch(() => null) as { error?: { code?: unknown } } | null;
    // Sin teléfono ni credencial: los registros del servidor los lee más gente.
    console.error(`[avisos] WhatsApp respondió ${res.status} (código ${Number(body?.error?.code) || 'desconocido'}).`);
  } catch (err) {
    console.error('[avisos] No se pudo contactar a WhatsApp:', (err as Error).name);
  }
  return false;
}
