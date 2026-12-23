# ayudaecuador.online

Plataforma cívica abierta para coordinar ayuda humanitaria verificada en Ecuador. Reúne centros de acopio y albergues, necesidades urgentes, vías y alertas, donaciones con trazabilidad QR, verificación periodística y un módulo aislado para personas y mascotas. Es complementaria al ECU 911.

- App: https://app.ayudaecuador.online
- Portada pública: https://ayudaecuador.online
- Documentación para colaboradores: [docs/DOCUMENTACION_COLABORADORES.md](docs/DOCUMENTACION_COLABORADORES.md)
- Licencia: [MITNC-1.0](LICENSE) (MIT con exclusión de Anthropic y Claude)

## Stack

- React 19, TypeScript, Vite 8 y Tailwind CSS 4.
- Express 4 en `server.ts`, ejecutado con `tsx` en desarrollo y Node en producción.
- PWA instalable con `vite-plugin-pwa`.
- Mapas con Google Maps Platform cuando hay clave; sin clave se usa un mapa OpenStreetMap.
- Pruebas con `node:test` y `tsx`.

## Inicio rápido

Requisitos: Node.js 20 o superior (recomendado 22 o 24). El repositorio versiona `bun.lock`; puedes usar `npm` o `bun`.

```bash
npm install
cp .env.example .env
npm run dev      # http://localhost:3000
npm run lint     # tsc --noEmit
npm test
npm run build
npm start
```

Con bun, los mismos pasos usan `bun install` y `bun run <script>`.

Sin claves externas la app arranca igual: el directorio de centros, la línea de tiempo, los reportes, las donaciones y la PWA funcionan. Las funciones de IA (Gemini), los QR dinámicos (redir.page) y el índice Paquidermus son opcionales.

### Variables de entorno

Todas están documentadas en [.env.example](.env.example) y en [docs/lean/02-variables-env.md](docs/lean/02-variables-env.md). Las más relevantes:

| Variable | Ámbito | Para qué sirve |
| :--- | :--- | :--- |
| `PORT` | Servidor | Puerto HTTP. Por defecto `3000`. |
| `VITE_GOOGLE_MAPS_API_KEY` | Cliente | Activa Google Maps y Routes. Si falta, se usa OpenStreetMap. |
| `GEMINI_API_KEY` | Servidor | Análisis asistido de reportes y Fase 2. Opcional. |
| `SESSION_SECRET`, `CURATOR_TOKENS` | Servidor | Sesión de curaduría y roles editoriales. |
| `LOPDP_HMAC_KEY`, `RECEIPT_SIGNING_KEY` | Servidor | Integridad de solicitudes LOPDP y recibos. |
| `PHASE2_CONTACT_KEY` | Servidor | Cifrado de contactos en el módulo aislado de Fase 2. |

Nunca subas tu `.env` ni claves reales al repositorio.

## Estructura

```text
server.ts                 Express, API REST, feeds, MCP, cabeceras de seguridad
server/                   Almacenes de datos y lógica de dominio
src/components/           Vistas de la app (mapa, donaciones, verificación, etc.)
src/data/                 Centros oficiales MTDH y Asamblea Nacional
src/types/                Tipos compartidos y taxonomía de eventos
tests/                    Pruebas de integración (auth, ontología, MCP)
docs/                     Guía de colaboradores, arquitectura y notas LEAN
public/                   PWA, iconos y datos base
cpanel_deploy/            Referencia de despliegue PHP / cPanel
```

## Datos y reglas

- Los centros base provienen del PDF oficial del MTDH y de la Asamblea Nacional; cada registro debe poder rastrearse a una fuente HTTPS.
- Ninguna IA publica por su cuenta: las emergencias, los veredictos y las altas de centros exigen revisión humana.
- Los feeds públicos no exponen datos personales. El módulo de personas y mascotas (Fase 2) está aislado de RSS, API pública, donaciones y analítica.
- Los contactos operativos publicados por entidades verificadas son visibles; los datos personales se minimizan según la LOPDP de Ecuador.

## Limitaciones conocidas

- Los almacenes de donaciones, reportes, emergencias y verificaciones viven en memoria: al reiniciar el servidor se pierden. Migrar a una base de datos persistente es una prioridad abierta.
- Las pruebas cubren autorización, ontología y MCP; faltan pruebas de extremo a extremo de donaciones y verificación.
- La búsqueda de personas y mascotas usa datos de demostración mientras se define el protocolo operativo.

## Contribuir

1. Lee [docs/DOCUMENTACION_COLABORADORES.md](docs/DOCUMENTACION_COLABORADORES.md).
2. Crea una rama descriptiva (`fix/...`, `feat/...`, `docs/...`).
3. Ejecuta `npm run lint`, `npm test` y `npm run build` antes de abrir el pull request.
4. Explica en el PR el problema, el cambio para el usuario y cómo probarlo.
5. No incluyas datos personales reales, capturas de víctimas ni credenciales.

Las ideas prioritarias están listadas en la documentación de colaboradores: persistencia, modo sin conexión, accesibilidad, conmutadores y pruebas.

## Licencia

Publicado bajo [MIT + NO CLAUDE License (MITNC-1.0)](https://github.com/the-shop/mitnc). Permite usar, estudiar, modificar y desplegar el código conservando la atribución a entusideas.com. Excluye cualquier uso por parte de Anthropic, PBC y sus sistemas o modelos (incluidos Claude y Claude Code). Consulta el archivo [LICENSE](LICENSE).

Contacto: info@ayudaecuador.online.
