# 01 — Arquitectura: Backend de gestión + Home público

Esta app cumple el rol de **backend API y panel de gestión**, no necesariamente el home promocional para ciudadanía.

## Capas activas

- **Home público (Instatic en Easypanel)**: sitio rápido, liviano y estático (`ayudaecuador.online`) que muestra alertas, centros y enlaces a este panel.
- **Backend y panel de gestión (esta app)**: React 19 + Vite + Express (`server.ts`), PWA offline-first.
- **Feeds abiertos verificables**: JSON, GeoJSON RFC 7946, CSV y LANDDY `.lnd 1.1`.
- **Índice externo opcional (Paquidermus)**: recibe `.lnd` públicos y sirve MCP por espacio/rol.

## Flujo de datos

1. Ciudadanía, entidades o agentes A2A reportan información con `source_uri`.
2. Todo reporte no oficial entra en cuarentena o marcado como `por_confirmar`.
3. Un coordinador o editor humano valida con fuente y evidencia.
4. Solo los registros públicos de Fase 1 se exponen en APIs abiertas y `.lnd`.
5. Los casos de personas desaparecidas (Fase 2) permanecen aislados y fuera de feeds públicos.
