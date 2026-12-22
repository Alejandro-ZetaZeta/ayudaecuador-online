---
title: Manual de ontología dinámica, impacto y reportes autogestionados con IA
collection: docs
updated_at: 2026-12-22
phase2_safe: true
---

# Ontología dinámica, grafo de impacto y estudio de reportes

La cola de curación y los reportes **no usan botones ni categorías fijas**. Todo nace del registro de tipos operativos (`/api/v1/ontology/schema`), donde conviven 6 tipos base (`acopio`, `albergue`, `organizacion`, `necesidad`, `via`, `alerta`) y cualquier tipo nuevo que cree un Coordinador o Super Admin desde el panel.

## 1. Crear un tipo operativo personalizado

```bash
curl -X POST http://127.0.0.1:3000/api/v1/ontology/types \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $CURATOR_TOKEN" \
  -d '{
    "id": "punto_agua",
    "label": "Punto de agua potable",
    "flow": "necesidades",
    "default_ttl_hours": 12,
    "default_severity": "P3_agua_salud",
    "initial_state": "disponible",
    "states": [
      { "id": "disponible", "label": "Disponible", "tone": "normal" },
      { "id": "bajo_caudal", "label": "Bajo caudal", "tone": "warning" },
      { "id": "agotado", "label": "Agotado", "tone": "critical" }
    ],
    "actions": [
      { "id": "ok", "label": "Disponible", "to_state": "disponible" },
      { "id": "low", "label": "Bajo caudal", "to_state": "bajo_caudal", "impact_check": true },
      { "id": "empty", "label": "Agotado", "to_state": "agotado", "required_field": "note", "requires_double_confirm": true, "impact_check": true }
    ]
  }'
```

Al guardar se crea un **candidato**. Publica con `POST /api/v1/ontology/versions/publish` (idempotente; nunca sobrescribe una versión ya publicada). Tras publicar:
1. La cola de curación muestra únicamente las acciones válidas de `punto_agua`.
2. Cualquier transición inválida (por ejemplo `via -> saturado`) se bloquea con `HTTP 422`.
3. El estudio de reportes incluye `punto_agua` en filtros, gráficos, KPIs y exportaciones `.lnd`, JSON y CSV.

## 2. Alertas de impacto y doble confirmación P1

```bash
# Previsualizar qué nodos ligados se afectan antes de cambiar estado
curl -X POST http://127.0.0.1:3000/api/v1/ontology/impact-preview \
  -H "Content-Type: application/json" \
  -d '{"item_id":"<id-o-codigo>","target_state":"cerrada_total"}'
```

Si una transición es crítica (`requires_double_confirm: true` o prioridad P1), omitir `double_confirmed: true` responde `HTTP 409` con el detalle de nodos afectados.

## 3. Reportes autogestionados con IA (`POST /api/v1/ontology/reports/ai-plan`)

El servidor envía **únicamente** el esquema de ontología y conteos agregados Fase 1 (sin teléfonos, sin flyers, sin datos personales y sin Fase 2) a Gemini (`gemini-helium` vía `ai.interactions.create` con `store: false` y JSON estructurado). La IA responde:
- Enfoque recomendado (`focus_category`, `focus_province`, `priority_filter`)
- Resumen ejecutivo breve en español operativo
- Lista de widgets sugeridos (`kpi_strip`, `status_matrix`, `province_coverage`, `freshness_health`, `dependency_risks`, `social_feed`)
- Acciones inmediatas priorizadas
- Bloque `.lnd` listo para copiar o descargar

Si falta `GEMINI_API_KEY` o se supera `AI_MAX_CALLS_PER_MIN`, el servidor devuelve el error real para que la vista determinista siga operando sin inventar salidas simuladas.
