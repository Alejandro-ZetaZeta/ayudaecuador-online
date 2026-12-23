import crypto from 'node:crypto';
import type { Request } from 'express';
import { loadPersisted, savePersisted } from './persistence.ts';

export type ShortLinkKind = 'center' | 'donation_lot' | 'source_verification';
export type ShortLinkStatus = 'activo' | 'revocado';

export interface ShortLinkRecord {
  code: string;
  kind: ShortLinkKind;
  target_key: string;
  label: string;
  canonical_path: string; // STRICT relative hash path: /#centro-..., /#lote-..., /#fuente-...
  external_redir_url: string | null;
  external_redir_id: string | null;
  status: ShortLinkStatus;
  scan_count: number;
  created_by_role: string;
  revoked_reason: string | null;
  created_at: string;
  last_scanned_at: string | null;
}

const ALLOWED_PATH_PREFIXES: Record<ShortLinkKind, string> = {
  center: '/#centro-',
  donation_lot: '/#lote-',
  source_verification: '/#fuente-',
};

const shortLinksStore = new Map<string, ShortLinkRecord>();
const targetKeyIndex = new Map<string, string>(); // `${kind}:${target_key}` -> code

function persistShortLinksState(): void {
  savePersisted<ShortLinkRecord[]>('short_links', Array.from(shortLinksStore.values()));
}

const savedShortLinks = loadPersisted<ShortLinkRecord[]>('short_links');
if (Array.isArray(savedShortLinks)) {
  for (const record of savedShortLinks) {
    if (!record || typeof record.code !== 'string' || typeof record.target_key !== 'string') {
      continue;
    }
    shortLinksStore.set(record.code, record);
    targetKeyIndex.set(`${record.kind}:${record.target_key.toLowerCase()}`, record.code);
  }
}

function sanitizeCode(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

export function resolvePublicOrigin(req?: Request): string {
  const configured = process.env.PUBLIC_APP_ORIGIN?.trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(configured)) {
    return configured;
  }
  if (req) {
    const xfProto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
    const proto = xfProto === 'https' || xfProto === 'http' ? xfProto : req.protocol || 'http';
    const xfHost = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim();
    const host = (xfHost || req.get('host') || '').trim();
    if (host && /^[a-z0-9.-]+(:\d+)?$/i.test(host)) {
      return `${proto}://${host}`;
    }
  }
  return process.env.NODE_ENV === 'production'
    ? 'https://app.ayudaecuador.online'
    : 'http://localhost:3000';
}

function defaultCodeFor(kind: ShortLinkKind, targetKey: string): string {
  const prefix = kind === 'center' ? 'ctr' : kind === 'donation_lot' ? 'lot' : 'src';
  const cleanKey = sanitizeCode(targetKey).slice(0, 32);
  if (cleanKey.length >= 2) {
    return `${prefix}-${cleanKey}`;
  }
  return `${prefix}-${crypto.randomBytes(3).toString('hex')}`;
}

export function getOrCreateShortLink(input: {
  kind: ShortLinkKind;
  target_key: string;
  label: string;
  canonical_path: string;
  actor_role?: string;
  preferred_code?: string;
}): ShortLinkRecord {
  const expectedPrefix = ALLOWED_PATH_PREFIXES[input.kind];
  if (!input.canonical_path.startsWith(expectedPrefix)) {
    throw new Error(`Invalid canonical path for ${input.kind}: must start with ${expectedPrefix}`);
  }
  // Never allow Phase 2 paths in short links
  if (/reunification|fase2|phase2|persona|mascota/i.test(input.canonical_path)) {
    throw new Error('Phase 2 entities are strictly excluded from QR/short links.');
  }

  const indexKey = `${input.kind}:${input.target_key.toLowerCase()}`;
  const existingCode = targetKeyIndex.get(indexKey);
  if (existingCode) {
    const existing = shortLinksStore.get(existingCode);
    if (existing) {
      if (input.label.trim()) {
        existing.label = input.label.trim().slice(0, 120);
        persistShortLinksState();
      }
      return existing;
    }
  }

  let code = input.preferred_code
    ? sanitizeCode(input.preferred_code)
    : defaultCodeFor(input.kind, input.target_key);
  if (!code) code = defaultCodeFor(input.kind, input.target_key);
  if (shortLinksStore.has(code)) {
    code = `${code.slice(0, 40)}-${crypto.randomBytes(2).toString('hex')}`;
  }

  const record: ShortLinkRecord = {
    code,
    kind: input.kind,
    target_key: input.target_key,
    label: input.label.trim().slice(0, 120) || code,
    canonical_path: input.canonical_path,
    external_redir_url: null,
    external_redir_id: null,
    status: 'activo',
    scan_count: 0,
    created_by_role: input.actor_role || 'system',
    revoked_reason: null,
    created_at: new Date().toISOString(),
    last_scanned_at: null,
  };

  shortLinksStore.set(code, record);
  targetKeyIndex.set(indexKey, code);
  persistShortLinksState();
  return record;
}

export function attachExternalRedirAlias(code: string, externalUrl: string, externalId?: string | null): void {
  const rec = shortLinksStore.get(sanitizeCode(code));
  if (!rec) return;
  rec.external_redir_url = externalUrl;
  rec.external_redir_id = externalId || null;
  persistShortLinksState();
}

export function getShortLink(code: string): ShortLinkRecord | null {
  return shortLinksStore.get(sanitizeCode(code)) || null;
}

export function recordShortLinkScan(code: string): ShortLinkRecord | null {
  const rec = shortLinksStore.get(sanitizeCode(code));
  if (!rec) return null;
  rec.scan_count += 1;
  rec.last_scanned_at = new Date().toISOString();
  persistShortLinksState();
  return rec;
}

export function revokeShortLink(code: string, actorRole: string, reason: string): ShortLinkRecord | null {
  const rec = shortLinksStore.get(sanitizeCode(code));
  if (!rec) return null;
  rec.status = 'revocado';
  rec.revoked_reason = `${actorRole}: ${reason.trim().slice(0, 200) || 'Revocado por verificación'}`;
  persistShortLinksState();
  return rec;
}

export function restoreShortLink(code: string): ShortLinkRecord | null {
  const rec = shortLinksStore.get(sanitizeCode(code));
  if (!rec) return null;
  rec.status = 'activo';
  rec.revoked_reason = null;
  persistShortLinksState();
  return rec;
}

export function listShortLinks(kind?: ShortLinkKind): ShortLinkRecord[] {
  const all = Array.from(shortLinksStore.values());
  return (kind ? all.filter((l) => l.kind === kind) : all).sort(
    (a, b) => b.created_at.localeCompare(a.created_at)
  );
}

// ---------------------------------------------------------------------------
// Pure TypeScript Code 128-B Barcode SVG Encoder (ISO/IEC 15417)
// Zero external packages — ideal for warehouse box labels & offline printing.
// ---------------------------------------------------------------------------
const CODE128_PATTERNS: string[] = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112',
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateCode128BSvg(rawText: string, height = 56): string {
  // Restrict to printable ASCII 32..126 for Code 128-B
  const text = rawText.replace(/[^\x20-\x7E]/g, '').slice(0, 48) || 'AYUDA-EC';
  const startB = 104;
  const stop = 106;
  const values: number[] = [startB];
  let checksum = startB;
  for (let i = 0; i < text.length; i++) {
    const val = text.charCodeAt(i) - 32;
    values.push(val);
    checksum += val * (i + 1);
  }
  values.push(checksum % 103);
  values.push(stop);

  const quiet = 10;
  let x = quiet;
  const rects: string[] = [];
  for (const v of values) {
    const pattern = CODE128_PATTERNS[v];
    if (!pattern) continue;
    for (let i = 0; i < pattern.length; i++) {
      const w = Number(pattern[i]);
      if (i % 2 === 0) {
        rects.push(`<rect x="${x}" y="4" width="${w}" height="${height}" fill="#1c1917"/>`);
      }
      x += w;
    }
  }
  const totalWidth = x + quiet;
  const svgHeight = height + 22;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${svgHeight}" width="${totalWidth * 2}" height="${svgHeight * 1.4}" role="img" aria-label="Código de barras ${escapeXml(text)}"><rect width="${totalWidth}" height="${svgHeight}" fill="#ffffff"/>${rects.join('')}<text x="${totalWidth / 2}" y="${svgHeight - 4}" text-anchor="middle" font-family="ui-monospace,monospace" font-size="9" fill="#1c1917">${escapeXml(text)}</text></svg>`;
}
