# 12. Cola Adaptativa, Ontología (`auto-ontology-mcp`) y Grafo (`Atlas`)

Cada tipo operativo define sus propios estados, acciones permitidas, campos requeridos, TTL y severidad (`P1`–`P5`), evitando botones incoherentes entre acopios, vías, alertas y necesidades urgentes.

## 1. Tipos base y extensibilidad
- **Incluidos:** `acopio`, `albergue`, `organizacion`, `necesidad`, `via`, `alerta`.
- **Extensibles desde el panel:** coordinadores y administradores (`coordinator`, `super_admin`) crean nuevos tipos (ej. *Puente*, *Punto de agua*, *Salud*, *Cuadrilla*) mediante `POST /api/v1/ontology/types`.
- **Regla anti-error:** el servidor rechaza transiciones inválidas (ej. marcar una `via` como `saturado` o `reubicado`) con `HTTP 422`.

## 2. Alertas de impacto y doble confirmación P1
- El grafo dirigido (`conecta_a`, `abastece_a`, `afecta_a`, `depende_de`, `ubicado_en`) calcula qué nodos dependen del registro antes de aplicar un cambio (`POST /api/v1/ontology/impact-preview`).
- Las acciones marcadas como críticas (`requires_double_confirm: true` o `P1_vida_rescate`) devuelven `HTTP 409` si no incluyen `double_confirmed: true` y motivo explícito en auditoría.

## 3. Conectores externos (con respaldo local)
- **`auto-ontology-mcp`:** `AUTO_ONTOLOGY_MCP_URL`, `AUTO_ONTOLOGY_MCP_TOKEN`. Lista blanca segura de consulta: `check_readiness`, `search_terms`, `get_term`, `get_term_sql_attributes`, `describe_table`, `ask_question`, `fetch`.
- **`Atlas`:** `ATLAS_API_URL`, `ATLAS_API_KEY`. Sincronización bajo demanda (`POST /api/v1/ontology/atlas/sync`) estrictamente limitada a nodos Fase 1 sin datos personales ni Fase 2.
- Si los servidores externos no responden o no están configurados, el sistema degrada al grafo y ontología local sin interrumpir la curación.
- Atlas embebido de solo lectura: `GET /api/v1/atlas/objects/:type`, `POST /api/v1/atlas/objectSets/load`. Solo sirve ítems `aprobado` de Fase 1.
- Autorización: `Authorization: Bearer <token>` cuyo hash esté en `CURATOR_TOKENS`. El `actor_role` del cliente se ignora.
