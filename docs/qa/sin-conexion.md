# Guiones sin conexión

Con un teléfono que pierde la señal. Cómo se usan: [README](README.md).

## SIN-01 · Un pedido sin señal espera y sale solo

- **Rol:** visitante
- **Pasos:** abrir «Necesito ayuda», cortar la conexión, llenar y enviar. Pulsar «Guardar y enviar al volver la señal» sin marcar la casilla. Marcar la autorización local y volver a pulsar el botón. Recuperar la señal antes de 24 horas.
- **Resultado esperado:** no se guarda automáticamente. La casilla empieza sin marcar y se exige para guardar. Después sale «Lo guardamos en tu teléfono». Al volver la señal se envía solo y muestra su código. El equipo recibe un pedido, con la hora del primer intento. El aviso explica cómo cancelar y que esto no avisa al ECU 911.

## SIN-02 · No se duplican pedidos

- **Rol:** visitante
- **Pasos:** enviar un pedido y perder la respuesta justo después de que el servidor lo recibió. Comprobar que ofrece reintentar o guardar con autorización. Probar «Intentar otra vez». Repetir con otro pedido, marcar la autorización local y pulsar «Guardar y enviar al volver la señal». Si aún espera, pulsar «Enviar ahora». En otro pedido, pulsar dos veces «Pedir ayuda».
- **Resultado esperado:** la respuesta perdida no autoriza un guardado. Ambos caminos conservan la clave y la hora del primer intento. El equipo ve cada pedido una sola vez.

## SIN-03 · Borrar un pedido que espera

- **Rol:** visitante
- **Pasos:** guardar un pedido sin señal con la casilla de autorización local. Pulsar «Borrar», cancelar y volver a borrar con confirmación. Recuperar la señal.
- **Resultado esperado:** pide confirmar antes de borrar. El formulario deja de decir que sigue guardado. No se envía nada.

## SIN-04 · El pedido sigue ahí al cerrar y abrir

- **Rol:** visitante
- **Pasos:** guardar un pedido sin señal con la casilla de autorización local. Cerrar la página y abrir otra con señal antes de 24 horas.
- **Resultado esperado:** el pedido se envía desde la página nueva. Sin autorización local, el formulario no crea un envío pendiente.

## SIN-05 · Abrir la web sin señal

- **Rol:** visitante
- **Pasos:** entrar una vez con señal. Cortar la conexión y volver a abrir la web.
- **Resultado esperado:** la portada y «Necesito ayuda» abren. Un aviso dice que no hay conexión.

## SIN-10 · Ver dónde hay ayuda sin señal

- **Rol:** visitante
- **Pasos:** abrir «Dónde hay ayuda» con señal. Cortar la conexión y volver a abrirla.
- **Resultado esperado:** se ven los lugares guardados que siguen vigentes, con su horario. Avisa que no se pudieron cargar todos.
