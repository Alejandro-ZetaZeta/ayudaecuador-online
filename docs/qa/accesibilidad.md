# Guiones de tamaños y accesibilidad

Todas las pruebas corren en celular (360 px) y computadora (1536×864), y al terminar revisan que no haya desborde horizontal ni errores en la consola. Estos guiones agregan lo demás. Cómo se usan: [README](README.md).

## ACC-01 · Todo control tiene nombre

- **Rol:** visitante y administración
- **Pasos:** recorrer todas las páginas públicas y las secciones del panel. Donde hay mapa, esperar a que salgan sus puntos.
- **Resultado esperado:** cada botón, enlace, campo e imagen tiene un nombre que un lector de pantalla puede leer. Cada página tiene un solo título principal y su idioma es español.

## ACC-02 · Usar la web con teclado

- **Rol:** visitante
- **Pasos:** con Tab, pulsar «Ir al contenido». Recorrer la portada. Llenar y enviar un pedido sin ratón.
- **Resultado esperado:** el foco se ve siempre. Al cambiar de página va al título. El pedido se envía.

## ACC-03 · Ventanas y pestañas con teclado

- **Rol:** visitante
- **Pasos:** abrir la ventana de entrada, recorrerla con Tab y cerrarla con Escape. Cambiar de pestaña con las flechas.
- **Resultado esperado:** el foco no sale de la ventana y, al cerrar, vuelve al botón que la abrió. Las flechas cambian de pestaña.

## ACC-04 · Botones cómodos en el celular

- **Rol:** visitante
- **Pasos:** en 360 px, medir los botones y enlaces principales de la portada y de «Necesito ayuda».
- **Resultado esperado:** todos miden al menos 44 px de alto.

## ACC-05 · La barra del panel cabe con poco espacio

- **Rol:** administración
- **Pasos:** con más de 99 pedidos sin atender, mirar la barra de arriba del panel en 320, 360 y 390 px, y en 1024 px. Repetir con la letra del navegador al 150 %.
- **Resultado esperado:** los botones quedan dentro de la barra, miden al menos 44 px y ninguno se monta sobre otro. El nombre de quien entró puede cortarse o quedar en icono, pero abre «Tu sesión».
