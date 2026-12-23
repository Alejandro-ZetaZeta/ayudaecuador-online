# Fase 2: Módulo Aislado de Reunificación (Personas y Mascotas) con IA

Este documento define la arquitectura, salvaguardas **LOPDP del Ecuador**, aislamiento estricto respecto a Fase 1 y operación agéntica **Human-in-the-Loop** del módulo de búsqueda y reunificación de personas y mascotas de **ayudaecuador.online**.

## 1. Regla de Aislamiento Estricto (Fase 1 vs. Fase 2)

> La app en línea usa Node y archivos, no MariaDB. Las filas de base de datos de esta tabla y las secciones 4 y 5 son de la versión PHP de `cpanel_deploy/`. Las rutas y las reglas de privacidad valen para las dos.

| Dimensión | Fase 1 (Centros de Acopio) | Fase 2 (Reunificación) |
| :--- | :--- | :--- |
| Base de datos MariaDB | `ayudaec_prod` | `ayudaec_phase2_reunification` (conexión `reunification`) |
| Archivo DDL | `/database/schema.sql` | `/database/schema_phase2_reunification.sql` |
| Rutas API | `/api/public/*`, `/api/v1/*`, `/api/ai/*` | `/api/v2/reunification/*` |
| Llaves foráneas cruzadas | Prohibidas | Prohibidas |
| Feeds abiertos (`.geojson`, `.lnd`) | Sí (solo centros verificados sin PII) | **No** (no se publican personas ni menores en feeds abiertos masivos) |

## 2. Salvaguardas LOPDP del Ecuador (`lopdp-ec-2026.1`)

1. **Protección reforzada de menores de edad (Art. 21 LOPDP):**
   - El campo `is_minor = true` exige declaración expresa de representante legal o autoridad (`guardian_authorization = true`).
   - En Node, `is_minor` es obligatorio para personas. Si no se ha confirmado la edad, selecciona la opción protegida. El expediente de un menor se recibe sin foto y permanece privado tras la aprobación. Solo `super_admin` puede consultarlo y registrar la verificación presencial.
   - Para autorizar un encuentro supervisado, el revisor debe confirmar la identidad, el vínculo y la presencia de la autoridad. El sistema registra su declaración y exige esa autorización para cerrar por reunificación. No verifica documentos ni contacta automáticamente a una institución.
2. **Cifrado de contacto y datos identificativos:**
   - Nombre completo real y teléfono/correo del reportante se cifran con **AES-256-GCM** en el servidor (clave dedicada `PHASE2_CONTACT_KEY` / `APP_KEY` en Laravel) y **jamás** se retornan en `GET /api/v2/reunification/cases`.
   - Las direcciones IP se registran únicamente como resumen **HMAC-SHA256** (`LOPDP_HMAC_KEY`).
3. **Eliminación de metadatos EXIF:**
   - Las imágenes cargadas desde navegador se re-codifican en `<canvas>` antes de enviarse (eliminando EXIF/GPS/modelo de cámara) y el servidor valida MIME real y tamaño máximo. En Laravel se re-codifican con `GD`/`Imagick` antes de guardar en almacenamiento privado (`storage/app/phase2_private`).
4. **Retención máxima y auto-anonimización:**
   - Node guarda esta fase en `PERSISTENCE_DIR`, en un archivo propio, y la conserva al reiniciar. Con `PERSISTENCE_DISABLED=1` queda solo en memoria. El servidor descarta los expedientes vencidos en cada petición y cada hora (por defecto, `PHASE2_RETENTION_DAYS=60`). Rechazar, archivar o marcar como reunido a un menor retira su expediente, reclamos, coincidencias y entradas vinculadas. Queda un evento de cierre sin identificación.
5. **Compuerta humana obligatoria (Human-in-the-Loop):**
   - Los reportes nuevos siempre ingresan en `status = 'pending_review'`.
   - En Node, las personas pasan por revisión manual. Para mascotas, el motor multimodal IA (`POST /api/v2/reunification/ai-match`) **solo sugiere candidatos** (`affinity_band: alta | media | baja`, señales coincidentes, divergencias y lista de verificación). **Nunca** publica un caso ni confirma un reencuentro automáticamente.

### Análisis opcional de mascotas en Node

El responsable del despliegue debe habilitar `PHASE2_AI_ENABLED=true` y configurar `GEMINI_API_KEY`. En cada solicitud a `analyze-photo` o `ai-match` se exige sesión de `super_admin` u `official_media`, `subject_kind: "pet"` y `external_analysis_approved: true`. Las sugerencias y la configuración se consultan con sesión en `GET /api/v2/reunification/matches`. El directorio de personas funciona sin Gemini.

Al comparar, solo se envían referencias temporales y rasgos de un vocabulario limitado. Se omiten los textos libres, nombres, códigos, ubicaciones y fotos del expediente. El revisor puede adjuntar una foto nueva después de comprobar que solo muestra la mascota. La aplicación retira metadatos y solicita `store: false`. La comprobación del contenido visible depende de quien revisa la foto. Los resultados son orientativos y requieren verificación humana.

## 3. Rutas del Módulo Aislado (`/api/v2/reunification/*`)

- `GET /api/v2/reunification/cases` — Listado público filtrado por `kind` (`person|pet`), `direction` (`missing|found`), `province`, `status` y búsqueda textual. Nunca expone contactos ni datos cifrados.
- `POST /api/v2/reunification/cases` — Registro de nuevo caso (requiere `lopdp_consent_accepted: true`; para menores exige `guardian_authorization: true`). Entra siempre en `pending_review`.
- `POST /api/v2/reunification/cases/:id/moderate` — Compuerta humana (`super_admin` o `official_media`) para aprobar, rechazar, marcar `reunited` o archivar.
- `POST /api/v2/reunification/ai-match` — Emparejamiento multimodal servidor-a-servidor (texto + imagen opcional) contra casos activos en sentido opuesto (`missing` <-> `found`).
- En Node, `GET /api/v2/reunification/cases?review=0` fuerza la vista pública, incluso con sesión abierta. Excluye pendientes, cerrados, vencidos y menores. El campo `summary` solo cuenta las fichas públicas. Sin el parámetro, la credencial Bearer de `official_media` conserva la vista editorial de adultos y mascotas.
- `GET /api/v2/reunification/cases?review=1` exige credenciales de revisión. El equipo ve el recuento de sus casos en `review_summary`, los reclamos a su cargo y sus coincidencias. Solo `super_admin` con `review=1` puede ver fichas de menores y la bitácora completa. Los medios oficiales solo acceden a eventos de su rol.
- `POST /api/v2/reunification/matches/:id/review` — Confirmación o descarte humano de una coincidencia sugerida por IA.

## 4. Variables de Entorno Adicionales (Laravel / cPanel)

```env
PHASE2_DB_HOST=127.0.0.1
PHASE2_DB_PORT=3306
PHASE2_DB_DATABASE=ayudaec_phase2_reunification
PHASE2_DB_USERNAME=ayudaec_phase2_user
PHASE2_DB_PASSWORD=
PHASE2_RETENTION_DAYS=60
PHASE2_CONTACT_KEY=
```

## 5. Despliegue de Fase 2 en cPanel

1. Crear una segunda base de datos MariaDB independiente (`ayudaec_phase2_reunification`) con un usuario SQL exclusivo sin permisos sobre `ayudaec_prod`.
2. Importar `/database/schema_phase2_reunification.sql`.
3. Configurar `PHASE2_DB_*`, `PHASE2_RETENTION_DAYS` y `PHASE2_CONTACT_KEY` en `ayuda_app/.env` (`chmod 0600`).
4. Activar la conexión `reunification` definida en `ayuda_app/config/database.php`.
5. Mantener siempre activo el enlace al número oficial **ECU 911** y Fiscalía / DINAPEN para casos de personas desaparecidas o menores.
