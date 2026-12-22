import fs from 'node:fs';
import path from 'node:path';

/**
 * Persistencia durable mínima para los almacenes que hoy viven en memoria.
 *
 * Cada almacén guarda una instantánea JSON en `PERSISTENCE_DIR` (por defecto
 * `.data` en el directorio de trabajo). La escritura es atómica (archivo
 * temporal + rename) para que un reinicio a mitad de escritura no deje un
 * archivo truncado. En pruebas la persistencia se desactiva salvo que
 * `PERSISTENCE_DIR` se pase explícitamente.
 */

const SNAPSHOT_VERSION = 1;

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

  const file = path.join(dir, `${name}.json`);
  let raw: string;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (error) {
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
    fs.writeFileSync(tmp, JSON.stringify(envelope), { encoding: 'utf8', mode: 0o600 });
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
