# Piezas del panel

`import { Section, List, Row, … } from './ui/admin'`. Usan las fichas de `src/public/design/tokens.css`; las clases `adm-*` están en `src/index.css`. Reglas de fondo: `DESIGN.md`.

**Título:** el armazón (`App.tsx`) ya pinta el `h1` y una frase de cada vista. No lo repitas: empieza con `<Page>` y `<Section title>` (h2).

| Pieza | Para qué |
|---|---|
| `Page`, `Section` (`title hint actions`) | Estructura. Una idea por sección |
| `Tabs` (`label tabs value onChange`) | Cambiar de herramienta dentro de una vista |
| `Toolbar` | Fila de búsqueda y filtros |
| `Choices` | Filtro corto de una opción |
| `List`, `Row` (`title meta aside actions children`) | Lista. Lo que va en `children` se abre al tocar |
| `DataTable` (`label columns rows rowKey`) | Comparar columnas; se apila en el teléfono |
| `Status` (`tone`) | Estado con icono y palabra |
| `Facts` (`items`) | Pares nombre y valor; omite vacíos |
| `More` (`summary`) | Información secundaria o técnica, plegada |
| `Empty`, `LoadError`, `Skeleton`, `Notice` | Vacío, fallo, carga, aviso |
| `TextField`, `TextAreaField`, `SelectField`, `Check`, `Fields two` | Formularios con etiqueta visible |
| `Button`, `ButtonLink`, `OutLink`, `Actions` | `primary` (uno por sección), `quiet`, `danger` |
| `CopyButton` (`value`) | Copiar un texto |
| `Dialog` (`open onClose title footer width side`) | Solo cuando hay que interrumpir. `side` la pega a la derecha |

`CompositePrimitives.tsx` (`InfoTooltip`, `ActionMenu`, `DetailModal`) sigue sirviendo para lo existente.

## Lo viejo

`--surface-*`, `--ink-*`, `--accent*`, `nb-*`, `seg-*`, `chip-*`, los tamaños `text-*` y los colores de Tailwind ya apuntan al diseño nuevo, con tema oscuro incluido. En código nuevo usa las piezas. Las utilidades de Tailwind llevan `!important`, así que ganan a `adm-*` y `pub-*`.

## Reglas

- Texto de 16 px o más; 15 px solo para notas técnicas. Botones de 44 px o más.
- Filas con líneas finas, no rejillas de tarjetas ni tarjetas dentro de tarjetas.
- Sin rótulos en mayúsculas sobre los títulos, sin bordes de color a un lado, sin emojis.
- Rojo solo para peligro o borrar; verde solo para algo ya confirmado.
- Español simple y de tú. Lo técnico va dentro de `More` o en el grupo «Técnico».

Otras clases: `pub-h3` (subtítulo dentro de una sección o ventana), `adm-pick` (fila que se elige con radio, ver Donaciones), `adm-wide` (campo a todo el ancho en `Fields two`), `data-print` (lo único que se imprime).
