# Avisos al equipo por WhatsApp

Cuando llega un pedido de ayuda, la app avisa por WhatsApp a los teléfonos del equipo.

- **Qué dice:** cuántos pedidos nuevos hay y en qué provincias. Nunca nombres, teléfonos, lugares exactos ni lo que escribió la persona.
- **Cuándo:** el primero sale enseguida. Los siguientes se juntan y salen cada 5 minutos.
- **Si falla:** el pedido se guarda igual, la app reintenta y el panel lo muestra en **Reportes → Pedidos de ayuda**. Un aviso en espera se pierde si el servidor se reinicia; el pedido no.

Usa la API oficial de Meta. Los avisos llegan a cada persona, no a un grupo: Meta solo permite grupos a cuentas de empresa oficiales. Meta puede cobrar por cada mensaje; revisa sus precios.

## Activarlo

1. En [Meta for Developers](https://developers.facebook.com/) crea una app de tipo empresa y agrégale WhatsApp.
2. Registra un número **que no se use en la aplicación de WhatsApp del teléfono**. Copia su **Phone number ID**.
3. Crea una plantilla de categoría **Utilidad**, en español (`es`), con el nombre `pedido_de_ayuda` y este texto:

   ```text
   Pedidos de ayuda nuevos: {{1}}. Provincia: {{2}}. Entra al panel de Ayuda Ecuador para atenderlos.
   ```

   Usa variables por número. Como ejemplo pon `2` y `Manabí`. Espera la aprobación.
4. Crea un usuario del sistema y genera un token con el permiso `whatsapp_business_messaging`. El token de prueba vence pronto: no lo uses.
5. Pide a cada persona del equipo que acepte recibir los avisos.
6. En el servidor, nunca en el repositorio:

   ```dotenv
   WHATSAPP_TOKEN="..."
   WHATSAPP_PHONE_NUMBER_ID="..."
   WHATSAPP_NOTIFY_TO="593990000001,593990000002"
   ```

7. Reinicia. En **Reportes → Pedidos de ayuda** dirá que están configurados. Envía un pedido de prueba: si llegó a todos, dirá que el equipo recibe avisos. Después archiva la prueba.

La app usa la versión `v23.0` de la API. Para otra, define `WHATSAPP_API_URL`, por ejemplo `https://graph.facebook.com/v26.0`.
