// Se carga antes que el servidor en las pruebas (node --import). El servidor no puede salir a internet:
// los RSS responden con una noticia inventada y cualquier otra dirección externa falla.
import dns from 'node:dns/promises';
import net from 'node:net';

const isLocal = (host) => !host || ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
const realFetch = globalThis.fetch;
const rss = (host) => `<?xml version="1.0"?><rss version="2.0"><channel><title>${host}</title><item>
<title>Noticia simulada de ${host}</title><link>https://${host}/noticia</link>
<description>Texto inventado para las pruebas.</description><pubDate>Tue, 22 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>`;

globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (isLocal(url.hostname)) return realFetch(input, init);
  const accept = new Headers(init?.headers).get('accept') ?? '';
  if (accept.includes('rss')) return new Response(rss(url.hostname), { headers: { 'Content-Type': 'application/rss+xml' } });
  throw new TypeError(`Las pruebas no salen a internet: ${url.hostname}`);
};

// Una IP pública cualquiera, para que la app acepte el dominio. Nadie se conecta a ella.
dns.lookup = async (_host, options) => (options?.all ? [{ address: '8.8.8.8', family: 4 }] : { address: '8.8.8.8', family: 4 });

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const [first] = Array.isArray(args[0]) ? args[0] : args;
  const host = typeof first === 'object' ? first?.host : typeof args[1] === 'string' ? args[1] : undefined;
  if (!isLocal(host)) throw new Error(`Las pruebas no salen a internet: ${host}`);
  return connect.apply(this, args);
};
