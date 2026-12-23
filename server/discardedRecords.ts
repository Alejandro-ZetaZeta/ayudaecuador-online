import crypto from 'node:crypto';
import { loadPersisted, savePersisted } from './persistence.ts';

/**
 * Guarda en `<almacén>.descartados-<huella>.json` lo que no se reconoció al cargar, para que el siguiente
 * guardado no lo borre. La huella sale del contenido: reiniciar varias veces no crea copias repetidas.
 * Devuelve false si no se pudo guardar; en ese caso no hay que escribir encima del original.
 */
export function setAsideDiscarded(store: string, rows: unknown[]): boolean {
  if (rows.length === 0) return true;
  const print = crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 12);
  const name = `${store}.descartados-${print}`;
  try {
    // Leerla primero dice si ya existe y la incluye entre los archivos que se cifran.
    return loadPersisted(name) !== null || savePersisted(name, rows);
  } catch (error) {
    console.error(`[persistencia] No se pudo revisar la copia ${name}:`, error);
    return false;
  }
}
