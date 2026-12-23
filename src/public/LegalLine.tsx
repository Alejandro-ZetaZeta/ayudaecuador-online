/** Una línea para los formularios. `sending` dice qué acepta la persona al enviar. Abre en otra pestaña para no perder lo escrito. */
export default function LegalLine({ sending }: { sending?: string }) {
  return (
    <p className="pub-hint">
      {sending && `${sending} `}Lee los <a href="#terminos" target="_blank" rel="noreferrer">Términos de uso</a> y la{' '}
      <a href="#privacidad" target="_blank" rel="noreferrer">Política de privacidad</a>
      <span className="pub-sr"> (se abren en otra pestaña)</span>.
    </p>
  );
}
