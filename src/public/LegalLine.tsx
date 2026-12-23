/** Una línea para los formularios. Abre en otra pestaña para no perder lo escrito. */
export default function LegalLine() {
  return (
    <p className="pub-hint">
      Lee los <a href="#terminos" target="_blank" rel="noreferrer">Términos de uso</a> y la{' '}
      <a href="#privacidad" target="_blank" rel="noreferrer">Política de privacidad</a>
      <span className="pub-sr"> (se abren en otra pestaña)</span>.
    </p>
  );
}
