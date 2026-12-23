# Reunificación privada en Laravel para cPanel

El directorio `GET /api/v2/reunification/cases` solo incluye adultos y mascotas activos o con una posible coincidencia. Excluye registros anonimizados o vencidos y omite notas de revisión. También con una sesión iniciada, un filtro en esta ruta solo puede restringir el resultado.

El equipo administrador accede por `GET /api/v2/reunification/review/cases` con sesión web activa y rol `super_admin`. Se registra la consulta en la bitácora de la base aislada. El listado privado incluye los casos pendientes con las iniciales de los menores. No devuelve los contactos ni los campos cifrados.

## Registro y revisión

- En reportes de personas se debe indicar `is_minor`. Para menores se exige autorización de representante o autoridad. La ficha se registra sin foto.
- Aprobar un caso de menor lo activa dentro de la bandeja privada. Solo `super_admin` puede moderarlo. Los medios oficiales pueden seguir moderando casos de adultos y mascotas.
- La ruta de moderación utiliza la sesión web y la protección CSRF de Laravel. Para marcar a un menor como reunificado, el expediente debe estar activo o tener una posible coincidencia. El operador declara `identity_verified`, `relationship_verified` y `authority_present` con el valor booleano `true`. Esta declaración registra una comprobación humana. El servidor no valida documentos ni contacta a una entidad.
- Al rechazar, archivar o reunificar a un menor, la transacción retira el expediente de la base de datos y registra el cierre sin nombre, código de caso ni notas. Las dos claves foráneas de `reunification_ai_matches` eliminan los pares asociados. La bitácora permanece inmutable.

## Retención y despliegue

Usar la conexión `reunification` y el esquema del proyecto en `database/schema_phase2_reunification.sql`. La cuenta de base de datos necesita poder borrar filas de `reunification_cases` y añadir filas a `reunification_audit_logs`. Las consultas excluyen registros vencidos de inmediato, independientemente del cron. `PHASE2_RETENTION_DAYS` rige los nuevos expedientes, con 60 días por defecto y un intervalo de 7 a 180 días.

La limpieza del historial **elimina definitivamente** las fichas de menores cerradas o vencidas. El controlador no guarda archivos de menores. Si se importaron archivos con otras herramientas, revisar esas referencias antes de activar la limpieza. La operación solo afecta a la base de reunificación. No borra archivos externos ni copias de seguridad.

1. Desde `ayuda_app`, revisar el alcance con `php artisan ayuda:phase2-purge --dry-run`. Solo imprime la cantidad.
2. Para habilitar la ejecución horaria, definir `PHASE2_PURGE_ENABLED=true`, configurar la conexión de Fase 2 y actualizar la caché de configuración si se usa. Mantener activo el cron de `php artisan schedule:run` de cPanel.
3. Verificar la programación con `php artisan schedule:list`. También se puede ejecutar una limpieza puntual con `php artisan ayuda:phase2-purge`.

## Comprobaciones

Desde `ayuda_app`, con las dependencias de desarrollo y SQLite disponibles, ejecutar `php vendor/bin/phpunit`. Las pruebas de privacidad envían solicitudes HTTP al kernel de Laravel con datos sintéticos y una base en memoria. Comprueban sesiones, filtros, caducidad, comprobaciones presenciales, cierre, eliminación en cascada y aislamiento de la base principal.
