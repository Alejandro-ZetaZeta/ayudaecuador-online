# Zonas expuestas a El Niño (SNGR)

«Tu provincia» muestra, al elegir una provincia, el nivel de alerta nacional y los cantones y parroquias que la Secretaría Nacional de Gestión de Riesgos (SNGR) identificó como expuestos. Datos: Polimétrica.

- **De dónde sale.** Nivel de alerta: <https://alertasecuador.gob.ec/el_nino/>, roja nacional desde el 29 de agosto de 2026 (Resolución 238), revisado el 24 de diciembre. Lista: el documento de zonas expuestas del mismo sitio, con 17 provincias, 143 cantones y 491 parroquias bajo 1.500 m s. n. m.
- **Dónde está.** `src/data/sngrExposedZones.ts`. Va dentro de la app y se lee sin señal. Los cantones llevan el nombre de `src/data/ecuadorCities.ts` y las parroquias, el de `public/geo`. El documento trae algunos mal escritos, como «Molleeturo». La única excepción es San Antonio de Cumbe, que el registro oficial escribe «Qumbe».
- **Qué no dice.** Es exposición, no daños: la pantalla aclara que no significa que haya una emergencia ahora.
- **Por qué van las parroquias.** En varios cantones son solo algunas. En Quito son diez, como Nanegalito y Pacto, y no la ciudad.
- **Cuándo se actualiza.** Si la SNGR cambia el nivel o publica otra lista. No vence cada día como las vías.

Pruebas: `tests/zonas-expuestas.test.ts` y el guion PUB-12.
