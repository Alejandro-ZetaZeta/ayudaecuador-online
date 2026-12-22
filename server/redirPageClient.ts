import QRCode from 'qrcode';
import type { Request } from 'express';
import {
  attachExternalRedirAlias,
  getOrCreateShortLink,
  resolvePublicOrigin,
  type ShortLinkKind,
  type ShortLinkRecord,
} from './shortLinksStore.ts';

const HOSTNAME_REGEX =
  /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const PHASE2_BLOCK_REGEX =
  /reunification|fase2|phase2|persona|mascota|desaparecid|missing|person\/verify/i;

export interface RedirPageStatus {
  configured: boolean;
  auth_mode: 'api_key' | 'oauth_access_token' | 'none';
  mode: 'external_api' | 'local_fallback';
  api_url: string;
  branded_domain: string | null;
  fase2_blocked: true;
  dns_cname_target: string;
}

function resolveBearer(): { token: string | null; authMode: 'api_key' | 'oauth_access_token' | 'none' } {
  const apiKey = process.env.REDIR_API_KEY?.trim() || '';
  if (apiKey) return { token: apiKey, authMode: 'api_key' };
  const oauth = process.env.REDIR_OAUTH_ACCESS_TOKEN?.trim() || '';
  if (oauth) return { token: oauth, authMode: 'oauth_access_token' };
  return { token: null, authMode: 'none' };
}

function isValidPublicHttps(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return false;
    if (host.startsWith('10.') || host.startsWith('192.168.') || host.startsWith('169.254.')) return false;
    return true;
  } catch {
    return false;
  }
}

export function getRedirPageStatus(): RedirPageStatus {
  const { token, authMode } = resolveBearer();
  const apiUrl = (process.env.REDIR_API_URL?.trim() || 'https://redir.page/api').replace(/\/+$/, '');
  const rawDomain = process.env.REDIR_BRANDED_DOMAIN?.trim().toLowerCase() || '';
  const brandedDomain = HOSTNAME_REGEX.test(rawDomain) ? rawDomain : null;

  return {
    configured: Boolean(token && isValidPublicHttps(apiUrl)),
    auth_mode: authMode,
    mode: token && isValidPublicHttps(apiUrl) ? 'external_api' : 'local_fallback',
    api_url: apiUrl,
    branded_domain: brandedDomain,
    fase2_blocked: true,
    dns_cname_target: 'cname.redir.page',
  };
}

export function validateBrandedHostname(rawDomain: string): { valid: boolean; hostname: string; error?: string } {
  const hostname = rawDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!HOSTNAME_REGEX.test(hostname)) {
    return { valid: false, hostname, error: 'Ingresa un subdominio o dominio válido (ej. qr.ayudaecuador.online).' };
  }
  if (
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'localhost'
  ) {
    return { valid: false, hostname, error: 'No se permiten dominios locales o internos.' };
  }
  return { valid: true, hostname };
}

export async function createBrandedDomainProxy(
  rawDomain: string,
  checkExternalUrlSafe: (url: string) => Promise<{ valid: boolean; reason: string }>
): Promise<{
  ok: boolean;
  configured: boolean;
  mode: 'external_api' | 'local_fallback';
  domain: string;
  dns_instructions: { type: 'CNAME'; host: string; value: string; note: string };
  upstream_status: number | null;
  message: string;
}> {
  const check = validateBrandedHostname(rawDomain);
  if (!check.valid) {
    throw new Error(check.error || 'Dominio inválido.');
  }

  const hostPart = check.hostname.split('.').length > 2 ? check.hostname.split('.')[0] : '@';
  const dnsInstructions = {
    type: 'CNAME' as const,
    host: hostPart,
    value: 'cname.redir.page',
    note: 'Después de crear el registro CNAME en tu DNS, define REDIR_BRANDED_DOMAIN en .env y reinicia el servidor.',
  };

  const { token } = resolveBearer();
  const status = getRedirPageStatus();
  if (!token) {
    return {
      ok: true,
      configured: false,
      mode: 'local_fallback',
      domain: check.hostname,
      dns_instructions: dnsInstructions,
      upstream_status: null,
      message:
        'REDIR_API_KEY no está configurada aún. Sigue el registro DNS CNAME y agrega REDIR_API_KEY + REDIR_BRANDED_DOMAIN en tu .env (redir.page solo para Fase 1).',
    };
  }

  const endpoint = `${status.api_url}/domains`;
  const urlSafety = await checkExternalUrlSafe(endpoint);
  if (!urlSafety.valid) {
    throw new Error(`Endpoint redir.page bloqueado por validación SSRF: ${urlSafety.reason}`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        domain: check.hostname,
        redirect: `https://ayudaecuador.online`,
      }),
      redirect: 'manual',
      signal: controller.signal,
    });

    const text = await upstream.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = {};
    }

    const ok = upstream.ok && parsed.error !== true && parsed.error !== 1;
    return {
      ok,
      configured: true,
      mode: 'external_api',
      domain: check.hostname,
      dns_instructions: dnsInstructions,
      upstream_status: upstream.status,
      message: ok
        ? `Dominio ${check.hostname} enviado a redir.page. Verifica propagación del CNAME.`
        : String(parsed.message || parsed.msg || `redir.page respondió HTTP ${upstream.status}. Revisa el token o endpoint /domains en tu cuenta.`),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function generateQrSvgLocal(payload: string, width = 220): Promise<string> {
  const safePayload = payload.trim();
  if (!safePayload || safePayload.length > 2400) {
    throw new Error('El contenido del QR está vacío o excede la capacidad óptima escaneable (2400 bytes).');
  }
  return QRCode.toString(safePayload, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 1,
    width: Math.min(Math.max(width, 128), 512),
    color: {
      dark: '#23211c',
      light: '#fffdf9',
    },
  });
}

function sanitizeCustomSlug(raw?: string): string | undefined {
  if (!raw) return undefined;
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return slug.length >= 2 ? slug : undefined;
}

export async function createCustomRedirLink(
  input: {
    kind: ShortLinkKind;
    target_key: string;
    label: string;
    canonical_path: string;
    custom_slug?: string;
    actor_role: string;
  },
  req: Request,
  checkExternalUrlSafe: (url: string) => Promise<{ valid: boolean; reason: string }>
): Promise<{
  short_link: ShortLinkRecord;
  internal_url: string;
  display_url: string;
  canonical_url: string;
  branded_domain: string | null;
  source: 'external_redir_page' | 'local_fallback';
  qr_svg: string;
  message: string;
}> {
  // Hard privacy wall: NEVER send Phase 2 / persons / pets to redir.page or public short links!
  const inspectText = `${input.target_key} ${input.label} ${input.canonical_path} ${input.custom_slug || ''}`;
  if (PHASE2_BLOCK_REGEX.test(inspectText)) {
    throw new Error(
      'Bloqueado por privacidad LOPDP: personas desaparecidas y mascotas (Fase 2) no pueden usar enlaces cortos externos ni redir.page. Usa únicamente tokens locales ucan1.'
    );
  }

  const slug = sanitizeCustomSlug(input.custom_slug);
  const shortLink = getOrCreateShortLink({
    kind: input.kind,
    target_key: input.target_key.trim().slice(0, 80),
    label: input.label.trim().slice(0, 120),
    canonical_path: input.canonical_path.trim(),
    actor_role: input.actor_role,
    preferred_code: slug,
  });

  const origin = resolvePublicOrigin(req);
  const internalUrl = `${origin}/r/${shortLink.code}`;
  const canonicalUrl = `${origin}${shortLink.canonical_path}`;
  const status = getRedirPageStatus();
  const { token } = resolveBearer();

  let displayUrl = shortLink.external_redir_url || internalUrl;
  let source: 'external_redir_page' | 'local_fallback' = shortLink.external_redir_url
    ? 'external_redir_page'
    : 'local_fallback';
  let message = 'Enlace corto local activo (/r/) y QR SVG generado en el servidor sin servicios externos.';

  if (!shortLink.external_redir_url && token && isValidPublicHttps(status.api_url)) {
    const endpoint = `${status.api_url}/url/add`;
    const urlSafety = await checkExternalUrlSafe(endpoint);
    if (urlSafety.valid) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const bodyPayload: Record<string, unknown> = {
          url: canonicalUrl,
          custom: slug || shortLink.code,
          metatitle: shortLink.label,
        };
        if (status.branded_domain) {
          bodyPayload.domain = `https://${status.branded_domain}`;
        }
        const upstream = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(bodyPayload),
          redirect: 'manual',
          signal: controller.signal,
        });
        if (upstream.ok) {
          const json = (await upstream.json()) as Record<string, unknown>;
          const candidateUrl =
            (typeof json.shorturl === 'string' && json.shorturl) ||
            (typeof json.short_url === 'string' && json.short_url) ||
            (typeof json.url === 'string' && json.url) ||
            '';
          if (candidateUrl && isValidPublicHttps(candidateUrl)) {
            attachExternalRedirAlias(
              shortLink.code,
              candidateUrl,
              json.id !== undefined && json.id !== null ? String(json.id) : null
            );
            displayUrl = candidateUrl;
            source = 'external_redir_page';
            message = `Alias creado en redir.page${status.branded_domain ? ` (${status.branded_domain})` : ''} con respaldo local /r/${shortLink.code}.`;
          }
        } else {
          message = `redir.page respondió HTTP ${upstream.status}; se mantiene el enlace local /r/${shortLink.code} sin interrumpir la operación.`;
        }
      } catch {
        message = `Sin conexión con redir.page; se generó enlace local offline /r/${shortLink.code}.`;
      } finally {
        clearTimeout(timer);
      }
    }
  }

  const qrSvg = await generateQrSvgLocal(displayUrl, 240);

  return {
    short_link: shortLink,
    internal_url: internalUrl,
    display_url: displayUrl,
    canonical_url: canonicalUrl,
    branded_domain: status.branded_domain,
    source,
    qr_svg: qrSvg,
    message,
  };
}
