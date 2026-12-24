# Guiones sin conexión

Con un teléfono que pierde la señal. Cómo se usan: [README](README.md).

## SIN-01 · Un pedido sin señal espera y sale solo

- **Rol:** visitante
- **Pasos:** abrir «Necesito ayuda», cortar la conexión, llenar y enviar. Recuperar la señal.
- **Resultado esperado:** sale «Lo guardamos en tu teléfono». Al volver la señal se envía solo y muestra su código. El equipo recibe un pedido, con la hora en que se escribió.

## SIN-02 · No se duplican pedidos

- **Rol:** visitante
- **Pasos:** enviar un pedido y perder la señal justo después de que el servidor lo recibió. Pulsar «Enviar ahora». En otro pedido, pulsar dos veces «Pedir ayuda».
- **Resultado esperado:** el equipo ve cada pedido una sola vez.

## SIN-03 · Borrar un pedido que espera

- **Rol:** visitante
- **Pasos:** con un pedido en espera, pulsar «Borrar» y confirmar. Recuperar la señal.
- **Resultado esperado:** pide confirmar antes de borrar. No se envía nada.

## SIN-04 · El pedido sigue ahí al cerrar y abrir

- **Rol:** visitante
- **Pasos:** guardar un pedido sin señal, cerrar la página y abrir otra cuando vuelve la señal.
- **Resultado esperado:** el pedido se envía desde la página nueva.

## SIN-05 · Abrir la web sin señal

- **Rol:** visitante
- **Pasos:** entrar una vez con señal. Cortar la conexión y volver a abrir la web.
- **Resultado esperado:** la portada y «Necesito ayuda» abren. Un aviso dice que no hay conexión.

## SIN-06 · Otra persona saca un pedido de una zona sin señal

- **Rol:** visitante
- **Cubre:** `#relevo`
- **Pasos:** dos personas abren la web con señal y la pierden. Una pide ayuda con foto y un texto largo, y pulsa «Que otra persona lo lleve». La otra escanea el código, pulsa «Llevar el pedido», cierra la web y la abre donde hay señal. Después, el primer teléfono recupera la señal.
- **Resultado esperado:** quien lo lleva no puede leer nada del pedido y ve «Entregaste 1 pedido de ayuda». El equipo ve que lo trajo otra persona y qué falta. Al final hay un solo pedido, con la foto y el texto completos.

## SIN-07 · Lleva un pedido quien nunca había abierto la web

- **Rol:** visitante
- **Pasos:** escanear el código sin señal en un teléfono que nunca abrió la web. No carga. Cargar esa misma pestaña cuando hay señal y pulsar «Llevar el pedido».
- **Resultado esperado:** el pedido llega.

## SIN-08 · Dejar de llevar un pedido

- **Rol:** visitante
- **Pasos:** abrir un código cortado. Después, abrir uno completo sin señal, llevarlo, pulsar «Dejar de llevar» y confirmar. Recuperar la señal.
- **Resultado esperado:** el código cortado avisa que está incompleto. Pide confirmar antes de borrar. No se entrega nada.

## SIN-09 · Sin configurar, el relevo no se ofrece

- **Rol:** visitante
- **Pasos:** con el servidor sin `RELAY_PRIVATE_KEY`, abrir «Necesito ayuda», dejar un pedido en espera y abrir `#relevo`.
- **Resultado esperado:** el pedido en espera funciona como siempre y no aparece «Que otra persona lo lleve». «Necesito ayuda» no lo explica y la página dice que todavía no está disponible.

## SIN-10 · Ver dónde hay ayuda sin señal

- **Rol:** visitante
- **Pasos:** abrir «Dónde hay ayuda» con señal. Cortar la conexión y volver a abrirla.
- **Resultado esperado:** se ven los lugares guardados que siguen vigentes, con su horario. Avisa que no se pudieron cargar todos.

## SIN-11 · Saber cómo pedir ayuda sin señal

- **Rol:** visitante
- **Pasos:** en «Necesito ayuda», abrir «¿Sin señal? Otra persona puede llevar tu pedido» y leer los pasos. Cortar la conexión, entrar otra vez y seguirlos.
- **Resultado esperado:** con señal, la explicación sale plegada; sin señal, sale abierta. Los botones se llaman igual que en los pasos. En «Reportar» no sale.

## SIN-15 · El equipo sabe qué fotos no se pudieron guardar

- **Rol:** visitante y coordinación
- **Pasos:** con el servidor sin espacio para fotos, otra persona trae un pedido que tenía una foto. Después, el teléfono original recupera la señal y la envía.
- **Resultado esperado:** la bandeja sigue diciendo «Falta 1 foto», avisa que no se pudo guardar y ya no promete que se completará.
