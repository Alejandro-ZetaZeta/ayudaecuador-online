# Guiones de privacidad y datos

Cómo se usan: [README](README.md).

## PRI-01 · El servidor no entrega nada privado sin sesión

- **Rol:** visitante
- **Pasos:** crear un pedido, un envío al muro, un centro, una donación, un voluntario, una persona buscada y una solicitud de datos, cada uno con teléfonos y textos inventados. Pedir sin sesión todas las direcciones públicas de la API.
- **Resultado esperado:** ningún teléfono, correo, contacto ni texto privado aparece en ninguna respuesta.

## PRI-02 · Nada privado en las páginas públicas

- **Rol:** visitante
- **Pasos:** con los mismos datos, recorrer todas las páginas públicas y las del panel sin entrar.
- **Resultado esperado:** ninguna página muestra esos datos.

## PRI-03 · Las fotos sin aprobar no se abren

- **Rol:** visitante
- **Pasos:** abrir la dirección de la foto de un pedido y la de un envío al muro sin revisar.
- **Resultado esperado:** el servidor no las entrega.

## PRI-04 · Lo guardado queda cifrado

- **Rol:** quien administra el servidor
- **Pasos:** crear los mismos datos y leer los archivos del disco.
- **Resultado esperado:** los nombres, teléfonos, lugares y textos privados no se leen en ningún archivo, y las fotos no se pueden abrir.

## DAT-01 · Los datos siguen ahí después de reiniciar

- **Rol:** visitante, coordinación y administración
- **Pasos:** crear un pedido, un centro aprobado con un pedido abierto, una donación, un aviso, un envío publicado en el muro y una solicitud de datos. Reiniciar el servidor.
- **Resultado esperado:** todo sigue igual, en público y en el panel. La sesión del equipo sigue abierta.
