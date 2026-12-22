import fs from 'node:fs/promises';
import path from 'node:path';

/** Archivos privados en disco: los reportes contienen teléfonos y fotos de personas afectadas. */
export interface PrivateFiles {
  put(key: string, body: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  list(prefix: string): Promise<string[]>;
  remove(key: string): Promise<void>;
}

function assertKey(key: string): void {
  if (!/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(key) || key.includes('..')) {
    throw new Error('Clave de almacenamiento inválida.');
  }
}

export function createPrivateFiles(root = path.resolve(process.env.UPLOADS_DIR?.trim() || 'data/uploads')): PrivateFiles {
  const resolve = (key: string) => {
    assertKey(key);
    return path.join(root, key);
  };
  return {
    async put(key, body) {
      const file = resolve(key);
      await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
      const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmp, body, { mode: 0o600 });
      await fs.rename(tmp, file);
    },
    async get(key) {
      try {
        return await fs.readFile(resolve(key));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw err;
      }
    },
    async list(prefix) {
      try {
        const names = await fs.readdir(resolve(prefix));
        return names.filter((n) => !n.endsWith('.tmp')).map((n) => `${prefix}/${n}`);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw err;
      }
    },
    async remove(key) {
      await fs.rm(resolve(key), { force: true });
    },
  };
}
