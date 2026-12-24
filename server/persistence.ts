import fs from 'node:fs';
import path from 'node:path';
import { encryptionEnabled, isSealed, needsSealing, seal, unseal, UnreadableFileError } from './atRest.ts';

/**
 * Persistencia durable mínima para los almacenes que hoy viven en memoria.
 *
 * Cada almacén guarda una instantánea JSON en `PERSISTENCE_DIR` (por defecto
 * `.data` en el directorio de trabajo). La escritura es atómica (archivo
 * temporal + rename) para que un reinicio a mitad de escritura no deje un
 * archivo truncado. En pruebas la persistencia se desactiva salvo que
 * `PERSISTENCE_DIR` se pase explícitamente.
 *
 * Con LOPDP_HMAC_KEY los archivos se guardan cifrados. La versión anterior de la app no sabe leerlos, así
 * que se empieza a cifrar pasados unos minutos del arranque: si el despliegue falla, se puede volver atrás.
 */

const SNAPSHOT_VERSION = 1;
export const SEAL_DELAY_MS = Number(process.env.SEAL_DELAY_MS ?? 10 * 60_000);

/** Almacenes que se leen con loadPersisted. La bandeja de avisos lee y cifra su archivo por su cuenta. */
const managed = new Set<string>();

function startsSealed(file: string): boolean {
  try {
    return isSealed(fs.readFileSync(file));
  } catch {
    return false;
  }
}

interface SnapshotEnvelope<T> {
  version: number;
  saved_at: string;
  data: T;
}

function resolvePersistenceDir(): string | null {
  if (process.env.PERSISTENCE_DISABLED === '1') return null;
  const configured = process.env.PERSISTENCE_DIR?.trim();
  if (configured) return path.resolve(configured);
  if (process.env.NODE_ENV === 'test') return null;
  return path.resolve(process.cwd(), '.data');
}

export function isPersistenceEnabled(): boolean {
  return resolvePersistenceDir() !== null;
}

export function loadPersisted<T>(name: string): T | null {
  const dir = resolvePersistenceDir();
  if (!dir) return null;

  managed.add(name);
  const file = path.join(dir, `${name}.json`);
  let raw: string;
  try {
    raw = unseal(`${name}.json`, fs.readFileSync(file)).toString('utf8');
  } catch (error) {
    if (error instanceof UnreadableFileError) {
      const kept = `${file}.otra-clave-${Date.now()}`;
      console.error(`[persistencia] ${error.message} Se conserva en ${kept}: con la clave correcta, devuélvele su nombre.`);
      // Si no se puede apartar, es mejor no arrancar que escribir encima de datos que aún se pueden recuperar.
      fs.renameSync(file, kept);
      return null;
    }
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    console.error(`[persistencia] No se pudo leer ${file}:`, error);
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<SnapshotEnvelope<T>>;
    if (!parsed || parsed.version !== SNAPSHOT_VERSION || parsed.data === undefined) {
      const versionLabel =
        parsed && typeof parsed.version === 'number' ? `v${parsed.version}` : 'desconocida';
      console.error(
        `[persistencia] ${file} tiene una versión ${versionLabel} no soportada; se preserva y se ignora.`
      );
      try {
        fs.renameSync(file, `${file}.unsupported-${versionLabel}-${Date.now()}`);
      } catch {
        // Si no se puede renombrar, el siguiente guardado podría reemplazarlo.
      }
      return null;
    }
    return parsed.data;
  } catch (error) {
    console.error(`[persistencia] ${file} está dañado; se renombra y se ignora.`, error);
    try {
      fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
    } catch {
      // Si tampoco se puede renombrar, seguimos con los datos base en memoria.
    }
    return null;
  }
}

export function savePersisted<T>(name: string, data: T): boolean {
  const dir = resolvePersistenceDir();
  if (!dir) return true;

  const file = path.join(dir, `${name}.json`);
  const tmp = path.join(dir, `${name}.${process.pid}.${Date.now()}.tmp`);
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const envelope: SnapshotEnvelope<T> = {
      version: SNAPSHOT_VERSION,
      saved_at: new Date().toISOString(),
      data,
    };
    const plain = Buffer.from(JSON.stringify(envelope));
    const sealNow = managed.has(name) && encryptionEnabled && (process.uptime() * 1000 >= SEAL_DELAY_MS || startsSealed(file));
    fs.writeFileSync(tmp, sealNow ? seal(`${name}.json`, plain) : plain, { mode: 0o600 });
    fs.renameSync(tmp, file);
    return true;
  } catch (error) {
    console.error(`[persistencia] No se pudo guardar ${file}:`, error);
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // Nada que limpiar.
    }
    return false;
  }
}

/** Cifra las instantáneas que siguen en claro o con una clave anterior. Devuelve cuántas cambió. */
export function sealPersisted(): number {
  const dir = resolvePersistenceDir();
  if (!dir || !encryptionEnabled) return 0;
  let changed = 0;
  for (const name of managed) {
    const file = path.join(dir, `${name}.json`);
    const tmp = `${file}.${process.pid}.tmp`;
    try {
      const raw = fs.readFileSync(file);
      if (!needsSealing(raw)) continue;
      fs.writeFileSync(tmp, seal(`${name}.json`, unseal(`${name}.json`, raw)), { mode: 0o600 });
      fs.renameSync(tmp, file);
      changed += 1;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`[persistencia] No se pudo cifrar ${file}:`, error);
      fs.rmSync(tmp, { force: true });
    }
  }
  return changed;
}

/**
 * Devuelve la lista guardada y le agrega los seeds nuevos que todavía no
 * existan. Así las actualizaciones de código pueden añadir datos base sin
 * perder los cambios de estado que ya estaban en disco.
 */
export function mergeSavedWithSeeds<T extends { id: string }>(
  seeds: T[],
  saved: T[] | null | undefined
): T[] {
  if (!Array.isArray(saved) || saved.length === 0) return [...seeds];
  const savedIds = new Set(saved.map((item) => item.id));
  return [...saved, ...seeds.filter((seed) => !savedIds.has(seed.id))];
}

/**
 * Un dato base que nadie del equipo tocó se cambia por su versión nueva del código.
 * Si alguien lo editó, manda lo que hizo esa persona.
 */
export function refreshUntouched<T extends { id: string; created_at: string; updated_at: string }>(seeds: T[], saved: T[]): T[] {
  const byId = new Map(seeds.map((seed) => [seed.id, seed]));
  return saved.map((item) => {
    const seed = byId.get(item.id);
    return seed && item.updated_at === item.created_at && Date.parse(seed.updated_at) > Date.parse(item.updated_at) ? seed : item;
  });
}
