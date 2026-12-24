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

## SIN-10 · Ver dónde hay ayuda sin señal

- **Rol:** visitante
- **Pasos:** abrir «Dónde hay ayuda» con señal. Cortar la conexión y volver a abrirla.
- **Resultado esperado:** se ven los lugares guardados que siguen vigentes, con su horario, y los albergues guardados. Un aviso dice que es la última lista disponible.

## SIN-12 · Consultar albergues y necesidades sin señal

- **Rol:** visitante
- **Pasos:** con señal, abrir «Albergues» y esperar a que aparezca la lista y la web quede disponible sin conexión. Cortar la conexión, recargar normalmente y elegir «Lo que se necesita».
- **Resultado esperado:** aparece el aviso de falta de conexión. La copia conserva los albergues con su ubicación, fecha y advertencia de antigüedad, y permite consultar las necesidades. Las filas sin más contenido no tienen un botón para abrir un detalle vacío.

## SIN-13 · Ver los albergues guardados en «Dónde hay ayuda»

- **Rol:** visitante
- **Pasos:** con señal, abrir «Dónde hay ayuda» y elegir «Dónde dormir». Cortar la conexión, recargar y volver a elegirlo. Pulsar «Cerca de mí» y ver el mapa. Abrir «Necesito ayuda» y elegir «Un lugar donde dormir». Mientras tanto, el equipo marca un albergue como lleno. Recuperar la señal.
- **Resultado esperado:** salen los mismos albergues, en el mismo orden, con su dirección, su distancia, lo que entregan y su fecha, y un aviso dice que es la última lista disponible. El mapa muestra sus puntos. No hay botones que abran un detalle vacío ni enlaces que no funcionen sin señal. Al volver la señal, la lista se actualiza sola y el albergue lleno deja de salir.

## SIN-14 · No mostrar albergues de una copia vencida

- **Rol:** visitante
- **Pasos:** con señal, abrir «Dónde hay ayuda». Cortar la conexión y esperar más de 72 horas. Recargar la página. Recuperar la señal.
- **Resultado esperado:** los albergues dejan de salir, también con la página abierta. Avisa que no se pudieron cargar todos los lugares y permite pedir ayuda. Al volver la señal salen de nuevo.
