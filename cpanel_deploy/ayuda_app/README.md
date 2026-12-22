# ayudaecuador.online (Base Laravel 11 · PHP 8.4 · Open Source)

Plataforma ciudadana de confianza para Ecuador que conecta ayuda humanitaria con **centros de acopio previamente verificados**, complementaria al **ECU 911** y organismos oficiales.

## Instalación en cPanel (con acceso SSH)

1. Sube `ayuda_app/` fuera de `public_html` (`/home/<usuario>/ayuda_app`) y el contenido de `public_html/` a `/home/<usuario>/public_html`.
2. Copia `.env.example` a `.env` (`chmod 600 .env`) y completa credenciales de MariaDB 10.6, Redis, `GEMINI_API_KEY` y opcionalmente `PAQUIDERMUS_MCP_URL`.
3. Instala dependencias sin paquetes de desarrollo:
   ```bash
   cd ~/ayuda_app
   composer install --no-dev --optimize-autoloader
   php artisan key:generate
   php artisan migrate --force
   php artisan db:seed --force
   php artisan ayuda:bootstrap-admin "Administrador General" "admin@ayudaecuador.online" "ClaveSeguraMin12Chars"
   php artisan config:cache
   php artisan route:cache
   ```
4. Configura un único Cron en cPanel cada minuto:
   ```bash
   * * * * * cd /home/<usuario>/ayuda_app && php artisan schedule:run >> /dev/null 2>&1
   ```

## Verificación y pruebas (cPanel / CI)
- Preflight de extensiones PHP, Redis, Memcached y permisos `.env` en servidor cPanel:
  ```bash
  perl bin/cpanel_preflight.pl
  ```
- Pruebas unitarias de seguridad (validación RUC/Cédula, anti-SSRF `UrlGuard` y clasificadores):
  ```bash
  ./vendor/bin/phpunit
  ```

## Estándares abiertos e interoperabilidad
- Formato de intercambio estructurado y citas verificables: [lnd-format](https://github.com/vikingux/lnd-format)
- Indexación MCP externa desacoplada: [paquidermus-index](https://github.com/vikingux/paquidermus-index)
