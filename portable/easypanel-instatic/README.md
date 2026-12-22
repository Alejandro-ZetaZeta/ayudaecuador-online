# Home público en Easypanel con Instatic

Esta aplicación (`app.ayudaecuador.online`) funciona como **backend y panel de gestión**. El **home público estático** se despliega aparte en Easypanel usando [corebunch/instatic](https://github.com/corebunch/instatic).

## Pasos rápidos en Easypanel

1. Crea un nuevo proyecto en tu Easypanel y añade un servicio **Compose**.
2. Pega el contenido de `compose.yml` de esta carpeta.
3. Configura las variables:
   - `INSTATIC_PUBLIC_URL`: tu dominio público (ej. `https://ayudaecuador.online`).
   - `INSTATIC_PORT`: `3001`.
   - `APP_URL`: URL pública de este backend (ej. `https://app.ayudaecuador.online`).
4. Verifica que el volumen `instatic_storage` esté montado en `/app/storage` para no perder páginas ni base interna.
5. Apunta el dominio raíz al puerto `3001`.

## Endpoints públicos que consume Instatic

- Centros verificados (JSON): `/api/public/centers`
- Centros verificados (GeoJSON): `/api/v1/public/centers.geojson`
- Centros verificados (CSV): `/api/v1/public/centers.csv`
- Línea de tiempo unificada: `/api/v1/timeline`
- Alertas y vías activas: `/api/v1/emergencies?only_active=true` y `/api/v1/infrastructure`
- Paquete verificable offline: `/api/v1/public/offline-pack.lnd`
