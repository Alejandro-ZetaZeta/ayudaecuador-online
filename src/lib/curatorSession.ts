const TOKEN_KEY = 'ayudaec_curator_token';

export function readCuratorToken(): string {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function writeCuratorToken(token: string): void {
  try {
    const clean = token.trim();
    if (clean) sessionStorage.setItem(TOKEN_KEY, clean);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* sessionStorage puede estar bloqueado */
  }
}

export function curatorAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  const token = readCuratorToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export async function openCuratorSession(token: string): Promise<{ ok: boolean; role?: string; error?: string }> {
  const clean = token.trim();
  try {
    if (!clean) {
      writeCuratorToken('');
      await fetch('/api/v1/auth/logout', { method: 'POST' });
      return { ok: true };
    }
    const res = await fetch('/api/v1/auth/curator-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clean}` },
      body: JSON.stringify({ token: clean }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: body.error || 'Token de curador inválido.' };
    writeCuratorToken(clean);
    return { ok: true, role: body.role };
  } catch {
    return { ok: false, error: 'No se pudo validar el token por un fallo de red.' };
  }
}

export async function readCuratorSession(signal?: AbortSignal): Promise<{ authenticated: boolean; role: string }> {
  try {
    const res = await fetch('/api/v1/auth/me', { headers: curatorAuthHeaders(), signal });
    if (!res.ok) return { authenticated: false, role: 'public' };
    const body = await res.json();
    return { authenticated: Boolean(body.authenticated), role: String(body.role || 'public') };
  } catch {
    return { authenticated: false, role: 'public' };
  }
}
