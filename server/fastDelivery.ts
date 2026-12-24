import path from 'node:path';
import compression from 'compression';
import express, { type RequestHandler } from 'express';

/** Datos que se publican tal cual, sin nada privado. Para comprimir otra ruta, añádela aquí. */
const PUBLIC_DATA = new Set(['/api/public/centers', '/api/public/bulletins']);

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/**
 * Comprime la página y las listas públicas: con mala señal, el peso decide cuánto se espera para pedir ayuda.
 * El resto de la API no se comprime, porque puede mezclar datos privados con texto que envía cualquiera
 * y el tamaño de la respuesta podría delatarlos (ataque BREACH).
 */
export function compressPublicContent(): RequestHandler {
  return compression({
    filter: (req, res) => {
      const route = req.originalUrl.split('?')[0].toLowerCase();
      if (route.startsWith('/api') && !PUBLIC_DATA.has(route)) return false;
      return compression.filter(req, res);
    },
  });
}

/**
 * Archivos de la web. Los de /assets llevan una huella en el nombre: si cambia el contenido, cambia el nombre,
 * así que el teléfono puede guardarlos sin volver a preguntar. Los demás se comprueban en cada visita.
 */
export function serveWebFiles(distDir: string): RequestHandler {
  const assets = path.join(distDir, 'assets') + path.sep;
  return express.static(distDir, {
    setHeaders: (res, file) => {
      if (file.startsWith(assets)) res.setHeader('Cache-Control', `public, max-age=${ONE_YEAR_SECONDS}, immutable`);
    },
  });
}
