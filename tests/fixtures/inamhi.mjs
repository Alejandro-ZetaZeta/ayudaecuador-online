// Canal del INAMHI inventado, con el mismo formato que el real. Con `node --import` reemplaza la red del servidor de prueba.
const BASE = 'https://cap-sources.s3.amazonaws.com/ec-inamhi-es/';
export const FEED = `${BASE}rss.xml`;
export const url = (n) => `${BASE}2026-01-01-00-00-0${n}.xml`;
export const cuadro = (lat, lng, lado = 0.5) => [[lat, lng], [lat + lado, lng], [lat + lado, lng + lado], [lat, lng + lado], [lat, lng]].map((p) => p.join(',')).join(' ');

export const cap = ({ id = 'a1', status = 'Actual', type = 'Alert', refs = '', severity = 'Severe', sent = '2099-01-01T10:00:00-05:00', expires = '2099-01-03T16:00:00-05:00', area = 'Litoral', polygon = cuadro(-1.2, -80.4), text = '• Lluvias fuertes &amp; viento.' } = {}) => `<?xml version="1.0"?>
<cap:alert xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
<cap:identifier>${id}</cap:identifier><cap:sender>alguien@example.com</cap:sender><cap:sent>${sent}</cap:sent>
<cap:status>${status}</cap:status><cap:msgType>${type}</cap:msgType><cap:scope>Public</cap:scope>${refs && `<cap:references>${refs}</cap:references>`}
<cap:info><cap:event>lluvia</cap:event><cap:severity>${severity}</cap:severity><cap:onset>2099-01-01T16:00:00-05:00</cap:onset><cap:expires>${expires}</cap:expires>
<cap:headline>LLUVIAS Y TORMENTAS</cap:headline><cap:description>${text}</cap:description><cap:instruction>Escribe a alguien@example.com</cap:instruction><cap:contact>alguien@example.com</cap:contact>
<cap:area><cap:areaDesc>${area}</cap:areaDesc><cap:polygon>${polygon}</cap:polygon></cap:area></cap:info></cap:alert>`;

export const rss = (links) => `<?xml version="1.0"?><rss version="2.0"><channel><title>Alertas</title>${links.map((l) => `<item><title>x</title><link>${l}</link></item>`).join('')}</channel></rss>`;

/** `fetch` que solo conoce estos archivos y anota lo que se pide. */
export function red(archivos, pedidos = []) {
  return async (input) => {
    const pedido = String(input);
    pedidos.push(pedido);
    return pedido in archivos ? new Response(archivos[pedido]) : new Response('', { status: 503 });
  };
}

if (process.env.INAMHI_DE_PRUEBA) {
  const real = globalThis.fetch;
  const falso = red({ [FEED]: rss([url(1)]), [url(1)]: cap() });
  globalThis.fetch = (input, init) => (String(input).startsWith(BASE) ? falso(input) : real(input, init));
}
