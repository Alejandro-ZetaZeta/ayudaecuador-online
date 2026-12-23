import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const bin = (name: string) => path.join(ROOT, 'node_modules/.bin', name);

/**
 * Compila la web y el servidor como en Docker, en una carpeta temporal que se borra al terminar.
 * Está dentro del repo (e ignorada por Git) para que el servidor encuentre node_modules.
 */
export default function compilar() {
  const base = path.join(ROOT, '.e2e');
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, 'app-'));
  const borrar = () => fs.rmSync(dir, { recursive: true, force: true });
  try {
    // Vacía a propósito: la clave de Google de un .env no puede quedar en la compilación, y el mapa usa OpenStreetMap.
    const env = { ...process.env, NODE_ENV: 'production', VITE_GOOGLE_MAPS_API_KEY: '' };
    const run = (name: string, args: string[]) => execFileSync(bin(name), args, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    run('vite', ['build', '--outDir', path.join(dir, 'dist'), '--logLevel', 'error']);
    run('esbuild', ['server.ts', '--bundle', '--platform=node', '--format=esm', '--packages=external', `--outfile=${path.join(dir, 'server.mjs')}`]);
    for (const name of ['docs', 'public', 'portable', 'LICENSE']) fs.symlinkSync(path.join(ROOT, name), path.join(dir, name));
  } catch (error) {
    borrar();
    const { stderr } = error as { stderr?: Buffer };
    throw new Error(`No se pudo compilar la app para las pruebas:\n${stderr?.toString() || (error as Error).message}`);
  }
  process.env.E2E_APP_DIR = dir;
  return borrar;
}
