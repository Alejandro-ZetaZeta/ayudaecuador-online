# Avisos privados de testigos en Node

En **Personas y mascotas** un testigo puede indicar la provincia, el cantón, el sector aproximado, cuándo vio al menor y la prenda y color visibles. La bandeja no tiene campos para fotos, nombres, contactos, texto libre de descripción o una dirección exacta. Los campos de cantón y sector admiten letras, espacios, apóstrofos y guiones. El equipo debe tratar estos datos como sensibles.

En una emergencia se mantiene el enlace al [ECU 911](https://www.ecu911.gob.ec/alerta-ciudadana-a-linea-unica-9-1-1-permitio-localizacion-de-personas-desaparecidas/). Esta función no envía mensajes a entidades externas y no sustituye una llamada.

## Quién lo recibe

El canal viene desactivado. Antes de habilitarlo, el responsable del despliegue debe verificar al equipo que atenderá la bandeja, su horario, responsabilidades y procedimiento de actuación. El programa comprueba una credencial asignada por el operador. Esa comprobación por sí sola no acredita a una institución.

Para un servidor Node con HTTPS, un único proceso escritor y almacenamiento privado duradero, configurar en el servidor los siguientes valores.

- `PHASE2_TIP_RECEIVER` es el nombre público del equipo. No incluir datos personales.
- `PHASE2_TIP_TOKEN_SHA256` es el resumen SHA-256 hexadecimal de una credencial aleatoria exclusiva para el receptor. Entregar el secreto al receptor por un canal seguro. Mantenerlo separado de la clave de cifrado y de los tokens de curación.
- `PHASE2_CONTACT_KEY` debe ser estable, aleatoria y de al menos 32 caracteres. Se deriva una clave exclusiva para la bandeja.
- `PERSISTENCE_DIR` debe apuntar a un volumen privado fuera del contenido servido por la web. La persistencia debe estar habilitada. El servidor debe poder escribir y reemplazar archivos en ese volumen.

El nombre del receptor y la huella de la credencial determinan qué avisos puede abrir el equipo. Coordinar cambios de receptor o credencial después de tramitar la cola pendiente. Una credencial nueva no hereda las pistas anteriores. Si la clave de cifrado no corresponde o el archivo no es legible, el servidor bloquea la operación sin sobrescribir el archivo.

## Qué confirma cada estado

1. **Guardado** indica que se escribió el aviso cifrado. La aplicación conserva en memoria un comprobante aleatorio de esa pantalla. Reintentar el mismo envío no crea otra pista. Cerrar o recargar la sección pierde el comprobante.
2. En **Equipo receptor**, el operador se autentica y elige un motivo para consultar una pista. El listado inicial solo muestra referencias internas y tiempos. La lectura queda registrada y no cambia el estado.
3. **Recibido** exige que el receptor confirme la lectura. Registra el acuse y elimina el contenido. Este estado no garantiza una intervención ni una reunificación.
4. **Retirado** elimina el contenido a petición del testigo. Una copia ya vista fuera de la aplicación queda fuera del control del servidor.

Los avisos están separados del directorio, los reclamos, la IA y las exportaciones. En `phase2-tips.json` se guardan cifrados el contenido pendiente, el estado, la huella del comprobante y las últimas 30 consultas por aviso con su motivo, hora y huella del receptor. El sistema descarta los registros a las 24 horas del envío inicial. Comprueba los vencimientos al arrancar, al acceder y cada minuto mientras el canal está activo. Antes de desactivar la bandeja, retirar los registros pendientes y revisar las copias de seguridad y la retención de logs. Evitar registrar cuerpos de peticiones y cabeceras de autorización.

## Pruebas locales

`node --import tsx --test tests/reunification-tips.test.ts` crea bandejas temporales con datos ficticios y comprueba permisos, reintento, reinicio, caducidad, retiro, acuse y errores de almacenamiento. No contacta a una autoridad.
