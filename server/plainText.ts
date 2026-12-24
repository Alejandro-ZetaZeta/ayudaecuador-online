/** Saltos de línea, caracteres de control y marcas que invierten el orden del texto. */
const BREAKS = /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]+/gu;

/** Deja el texto en una sola línea: así nadie puede fingir otro campo u otro registro en los archivos abiertos. */
export const oneLine = (text: string): string => text.replace(BREAKS, ' ').trim();

/** ¿Lleva un teléfono, una cédula o un correo? Sirve para textos que se publican tal como se escriben. */
export const hasContact = (text: string): boolean => /\d(?:[\s.()-]*\d){8,}|\S@\S/.test(text);

/**
 * Cuentas de banco y cédulas escritas dentro de un texto. Cada espacio solo puede leerse de una manera:
 * así un texto largo, o lleno de espacios, no detiene el servidor.
 */
export const BANK_ACCOUNT = /(cuenta\s*(?:de\s*)?(?:(?:ahorros?|corriente)\s*)?(?:[:#-]\s*)?)(\d[\d\s-]{6,18}\d)/gi;
export const ID_CARD = /(c\.?\s?i\.?\s*(?:[:#-]\s*)?)(\d{10})/gi;

/** Texto si llegó texto; nunca convierte objetos, que pueden fallar al leerse. */
export const asText = (raw: unknown): string => (typeof raw === 'string' ? raw : '');
/** Número si llegó número o texto. */
export const asNumber = (raw: unknown): number => (typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN);
