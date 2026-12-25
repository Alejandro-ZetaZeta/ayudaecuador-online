import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TEST_CURATOR_TOKEN = 'test-curator-token-ayudaecuador';
export const TEST_ADMIN_TOKEN = 'test-admin-token-ayudaecuador';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function curatorTokenHeader(token = TEST_CURATOR_TOKEN): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

/** El rol lo da la credencial, no el cuerpo: si la petición dice actuar como equipo, entra con la de prueba. */
export function teamHeaders(actorRole: unknown): Record<string, string> {
  if (!actorRole || actorRole === 'public') return {};
  return { Authorization: `Bearer ${actorRole === 'coordinator' ? TEST_CURATOR_TOKEN : TEST_ADMIN_TOKEN}` };
}

export async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('No se pudo obtener un puerto libre.'));
        return;
      }
      const port = addr.port;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
    server.on('error', reject);
  });
}

export interface StartedServer {
  port: number;
  baseUrl: string;
  child: ChildProcess;
  stop: () => Promise<void>;
}

export async function startTestServer(extraEnv: Record<string, string> = {}): Promise<StartedServer> {
  const port = await getFreePort();
  const curatorHash = sha256Hex(TEST_CURATOR_TOKEN);
  const adminHash = sha256Hex(TEST_ADMIN_TOKEN);
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(port),
      DISABLE_HMR: 'true',
      SESSION_SECRET: 'test-session-secret-ayudaecuador',
      CURATOR_TOKENS: `coordinator:${curatorHash},super_admin:${adminHash}`,
      AUTO_ONTOLOGY_MCP_URL: '',
      ATLAS_API_URL: '',
      PERSISTENCE_DIR: '',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const started = Date.now();
  let lastError = '';
  while (Date.now() - started < 20000) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      if (res.ok) {
        return {
          port,
          baseUrl,
          child,
          stop: async () => {
            child.kill('SIGTERM');
            await new Promise((resolve) => setTimeout(resolve, 150));
            if (!child.killed) child.kill('SIGKILL');
          },
        };
      }
    } catch (err) {
      lastError = (err as Error).message;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  child.kill('SIGKILL');
  throw new Error(`El servidor de prueba no arrancó: ${lastError}`);
}

export async function jsonFetch(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { res, body: body as Record<string, unknown> };
}

/** Un JPEG de este tamaño, con su principio, sus datos y su final. No muestra nada. */
export function testJpeg(size = 128, ...segments: Buffer[]): Buffer {
  const head = Buffer.concat([Buffer.from([0xff, 0xd8]), ...segments, Buffer.from([0xff, 0xda, 0, 2])]);
  return Buffer.concat([head, Buffer.alloc(size - head.length - 2, 1), Buffer.from([0xff, 0xd9])]);
}
