/** Saltos de línea, caracteres de control y marcas que invierten el orden del texto. */
const BREAKS = /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]+/gu;

/** Deja el texto en una sola línea: así nadie puede fingir otro campo u otro registro en los archivos abiertos. */
export const oneLine = (text: string): string => text.replace(BREAKS, ' ').trim();

/** ¿Lleva un teléfono, una cédula o un correo? Sirve para textos que se publican tal como se escriben. */
export const hasContact = (text: string): boolean => /\d(?:[\s.()-]*\d){8,}|\S@\S/.test(text);
