# 13 · EmDash CMS y documentación completa

- **Dos capas de docs:**
  - `docs/lean/` (estilo Nanote): notas breves para edición rápida con IA sin perder contexto.
  - `docs/full/` y **EmDash CMS** (`github.com/emdash-cms/emdash`): manuales completos con ejemplos reales `curl`, JSON, Docker y diagramas.
- **Blueprint Easypanel:** `/portable/easypanel-emdash/compose.yml` (puerto `4321`).
- **Variables:** `EMDASH_PUBLIC_URL`, `EMDASH_PORT`, `EMDASH_MCP_ENABLED`.
- **Seguridad:** EmDash corre plugins aislados (sandbox) y expone MCP de documentación; **jamás** publicar secretos ni registros Fase 2.
- **Nota:** no se ha desplegado ningún servicio externo sin aprobación explícita.
