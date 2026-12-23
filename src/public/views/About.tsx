import { ButtonLink } from '../design/ui';

export default function About() {
  return (
    <div className="pub-about">
      <div className="pub-stack">
        <h1 className="pub-h1" tabIndex={-1}>Quiénes somos</h1>
        <p className="pub-about__lead">
          Somos un proyecto ciudadano. Solo queremos ayudar: que en medio de las inundaciones sea más fácil pedir ayuda, donar y saber qué está pasando.
        </p>
      </div>

      <section aria-labelledby="somos-no">
        <h2 className="pub-h2" id="somos-no">Lo que no somos</h2>
        <div className="pub-stack pub-prose">
          <p>No somos el Gobierno ni reemplazamos al ECU 911. Si hay peligro, llama primero al 911.</p>
          <p><strong>No pedimos ni recibimos dinero.</strong> Si alguien te lo pide en nuestro nombre, no somos nosotros.</p>
        </div>
      </section>

      <section aria-labelledby="somos-datos">
        <h2 className="pub-h2" id="somos-datos">De dónde salen los datos</h2>
        <div className="pub-stack pub-prose">
          <p>De lo que publican instituciones, medios y otras cuentas públicas. Junto a cada dato ponemos su fecha y el enlace a la fuente, para que lo revises tú también.</p>
          <p>Podemos equivocarnos y las cosas cambian rápido. Si ves un error, escríbenos.</p>
        </div>
      </section>

      <section aria-labelledby="somos-envias">
        <h2 className="pub-h2" id="somos-envias">Lo que nos envías</h2>
        <div className="pub-stack pub-prose">
          <p>Los pedidos de ayuda, los teléfonos y las fotos son privados. Solo los ve el equipo de coordinación.</p>
          <p>Si reportas una vía cerrada o un daño y el equipo lo confirma, puede publicar qué pasa y en qué lugar.</p>
        </div>
      </section>

      <section aria-labelledby="somos-quien">
        <h2 className="pub-h2" id="somos-quien">Quién lo hace</h2>
        <div className="pub-stack pub-prose">
          <p>
            Es un proyecto abierto de <a href="https://entusideas.com" target="_blank" rel="noreferrer">entusideas.com</a>, con la ayuda de voluntarios. Si quieres sumarte, escríbenos.
          </p>
          <div><ButtonLink variant="quiet" href="mailto:info@ayudaecuador.online">info@ayudaecuador.online</ButtonLink></div>
        </div>
      </section>
    </div>
  );
}
