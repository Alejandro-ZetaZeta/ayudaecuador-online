import LegalPage, { Items, type LegalSection } from '../LegalPage';
import { LEGAL, POR_CONFIRMAR } from '../legal';

const correo = <a href={`mailto:${LEGAL.correo}`}>{LEGAL.correo}</a>;
const privacidad = <a href="#privacidad">Política de privacidad</a>;

const SECTIONS: LegalSection[] = [
  {
    id: 'terminos-servicio',
    title: 'Qué es este servicio',
    body: (
      <>
        <p>ayudaecuador.online es una red ciudadana y gratuita. Sirve para pedir ayuda, donar bienes, reportar daños, buscar personas y mascotas, y ver información sobre las inundaciones en Ecuador.</p>
        <p>No somos el Gobierno ni un servicio de emergencia. <strong>No reemplazamos al ECU 911.</strong> Si hay peligro, llama primero al <a href="tel:911">911</a>.</p>
        <p>
          {(LEGAL.responsable as string) === POR_CONFIRMAR
            ? 'Quién responde legalmente por el servicio está por confirmar. Mientras tanto, escribe al correo de contacto.'
            : `Responde por el servicio: ${LEGAL.responsable}, ${LEGAL.identificacion}, con domicilio en ${LEGAL.domicilio}.`}
        </p>
        <p>Al usar la app aceptas estos términos. Si no estás de acuerdo, no envíes información.</p>
      </>
    ),
  },
  {
    id: 'terminos-limites',
    title: 'Lo que no podemos asegurar',
    body: (
      <Items>
        <li>Que alguien lea tu pedido enseguida, ni que la ayuda llegue.</li>
        <li>Que un albergue, un centro o una vía siga como dice la app. Las cosas cambian rápido: mira la fecha y la fuente, y llama antes de salir.</li>
        <li>Que el sitio funcione siempre. Puede fallar o quedarse sin conexión. Sin internet ves lo último que se guardó en tu teléfono.</li>
        <li>Que el mapa muestre todos los peligros. No lo uses como única guía para moverte por una zona inundada.</li>
      </Items>
    ),
  },
  {
    id: 'terminos-quien',
    title: 'Quién puede usarla',
    body: (
      <>
        <p>Cualquier persona puede ver la información pública y pedir ayuda. No hace falta crear una cuenta.</p>
        <p>Si tienes menos de 15 años, pide a tu mamá, a tu papá o a quien te represente que envíe los datos contigo. Si estás en peligro, no esperes: llama al 911.</p>
        <p>El panel del equipo pide una cuenta. Es personal: no compartas tu contraseña ni uses la cuenta de otra persona.</p>
      </>
    ),
  },
  {
    id: 'terminos-conducta',
    title: 'Lo que no se permite',
    body: (
      <>
        <Items>
          <li>Enviar pedidos, daños, entregas o rumores falsos.</li>
          <li>Publicar datos o fotos de otras personas sin su permiso.</li>
          <li>Subir al muro fotos donde se reconozca a niñas, niños o adolescentes sin permiso de quien los representa. Mejor no los muestres.</li>
          <li>Hacerte pasar por otra persona, una institución o el equipo.</li>
          <li>Pedir dinero, vender lo donado o usar la app para estafar, acosar o discriminar.</li>
          <li>Usar la búsqueda de personas para ubicar a alguien que no quiere ser encontrado o para hacerle daño.</li>
          <li>Atacar el sitio, entrar donde no tienes permiso o llenarlo de envíos automáticos.</li>
        </Items>
        <p>Un reporte falso puede quitarle ayuda a quien la necesita. Si vemos un posible delito, podemos avisar a la autoridad.</p>
      </>
    ),
  },
  {
    id: 'terminos-donaciones',
    title: 'Donaciones',
    body: (
      <>
        <p><strong>Solo en bienes. No pedimos ni recibimos dinero.</strong> Si alguien te lo pide en nuestro nombre, no somos nosotros. Avísanos.</p>
        <Items>
          <li>La app te muestra centros y registra lo que ofreces. El traslado lo organizas tú con el centro.</li>
          <li>Entrega cosas en buen estado, limpias y sin caducar. Confirma antes qué recibe el centro.</li>
          <li>Cada centro es responsable de lo que recibe y reparte. No podemos garantizar que una donación llegue a una persona concreta.</li>
          <li>El código QR y el registro ayudan a seguir la entrega. No son una factura ni un comprobante para impuestos.</li>
        </Items>
      </>
    ),
  },
  {
    id: 'terminos-contenido',
    title: 'Lo que envías: textos y fotos',
    body: (
      <>
        <p>Lo que envías sigue siendo tuyo. Envía solo textos y fotos que puedas compartir.</p>
        <p>Nos das un permiso gratuito y no exclusivo para guardarlo, revisarlo y usarlo para coordinar la ayuda. Si era para publicarse, también para mostrarlo en la app y ajustar su tamaño. No nos autorizas a venderlo ni a usarlo en publicidad.</p>
        <p>Puedes retirar ese permiso cuando quieras: escribe a {correo} con tu código o el enlace. No podemos borrar las copias que otras personas ya hayan hecho de algo público.</p>
        <p>Qué se publica y qué queda privado está en la {privacidad}.</p>
      </>
    ),
  },
  {
    id: 'terminos-moderacion',
    title: 'Revisión y retiro',
    body: (
      <>
        <p>El equipo revisa las fotos del muro, los reportes y las fichas de búsqueda antes de mostrarlos al público. Algunas cosas se ven sin revisión previa, como el perfil resumido de un voluntario.</p>
        <p>Revisar no significa que hayamos comprobado cada dato. Podemos no publicar, corregir, ocultar o borrar algo falso, peligroso o que viole estos términos.</p>
        <p>Si crees que nos equivocamos o ves algo que no debería estar, escribe a {correo}.</p>
      </>
    ),
  },
  {
    id: 'terminos-personas',
    title: 'Búsqueda de personas y mascotas',
    body: (
      <>
        <p>La app ayuda a cruzar información. No reemplaza la denuncia ante la autoridad. Si alguien desapareció, denúncialo de inmediato.</p>
        <p>No entregamos personas ni damos el contacto de quien reportó. Una coincidencia es solo una pista hasta que alguien la verifique.</p>
        <p>Si se trata de una niña, un niño o un adolescente, solo puede registrarlo quien lo representa o una autoridad. Su ficha no se publica ni acepta fotos. La entrega se coordina en persona con la autoridad competente.</p>
      </>
    ),
  },
  {
    id: 'terminos-voluntarios',
    title: 'Voluntariado',
    body: (
      <>
        <p>Ser voluntario es una decisión libre y sin pago. Inscribirte no crea una relación de trabajo con nosotros.</p>
        <p>Inscribirte no significa que hayamos comprobado tu identidad, tus títulos o tu experiencia. Tampoco los de otros voluntarios.</p>
        <p>Cuida tu seguridad, sigue las instrucciones de las autoridades y no entres a zonas de riesgo sin preparación. No te damos un seguro por inscribirte.</p>
      </>
    ),
  },
  {
    id: 'terminos-terceros',
    title: 'Datos y sitios de terceros',
    body: (
      <>
        <p>Mostramos información de instituciones, medios y otras fuentes públicas, con enlaces a sus sitios. Cada fuente es responsable de lo que publica y tiene sus propias reglas.</p>
        <p>Que mencionemos a una institución no significa que tengamos una alianza con ella.</p>
      </>
    ),
  },
  {
    id: 'terminos-licencia',
    title: 'Código de la app',
    body: (
      <>
        <p>El código tiene la licencia <a href="https://github.com/the-shop/mitnc" target="_blank" rel="noreferrer">MITNC-1.0</a>, «MIT + NO CLAUDE». Titular: entusideas.com — ayudaecuador.online, 2026.</p>
        <p>Permite usar, copiar, modificar y distribuir el código si conservas los avisos de la licencia. No es la MIT común: no da ningún permiso a Anthropic, a sus afiliadas ni a quienes la licencia llama «partes excluidas». Manda el texto completo del archivo LICENSE.</p>
        <p>Esa licencia es para el código. No te da permiso sobre los datos personales, las fotos de la gente ni el contenido de terceros.</p>
      </>
    ),
  },
  {
    id: 'terminos-responsabilidad',
    title: 'Responsabilidad',
    body: (
      <>
        <p>Ponemos cuidado, pero este es un servicio gratuito, hecho en una emergencia y con datos de muchas fuentes. En lo que la ley permite, no respondemos por:</p>
        <Items>
          <li>información equivocada o vieja que venga de otras personas o fuentes;</li>
          <li>lo que hagan los centros, donantes, voluntarios u otros usuarios;</li>
          <li>cortes del servicio que no dependen de nosotros.</li>
        </Items>
        <p><strong>Nada de esto te quita derechos que la ley no permite renunciar.</strong> Tampoco nos libera si causamos un daño con intención o por negligencia grave, ni de nuestros deberes al cuidar tus datos.</p>
      </>
    ),
  },
  {
    id: 'terminos-cambios',
    title: 'Cambios',
    body: (
      <p>Podemos cambiar estos términos. Pondremos aquí la nueva versión y su fecha. Los cambios valen desde esa fecha, no hacia atrás. Si un cambio necesita tu permiso, te lo pediremos.</p>
    ),
  },
  {
    id: 'terminos-ley',
    title: 'Ley y contacto',
    body: (
      <>
        <p>Se aplica la ley de la República del Ecuador. Si hay un problema, escríbenos primero para intentar resolverlo. Eso no te impide acudir a la autoridad o a los jueces competentes.</p>
        <p>Contacto: {correo}. Teléfono: {LEGAL.telefono}.</p>
      </>
    ),
  },
];

export default function Terminos() {
  return (
    <LegalPage
      title="Términos de uso"
      lead="Las reglas para usar ayudaecuador.online, en palabras sencillas."
      summary={[
        <><strong>No somos el ECU 911.</strong> Si hay peligro, llama primero al 911.</>,
        'La información puede cambiar o tener errores. Confirma antes de salir.',
        'Solo se donan bienes, nunca dinero. No garantizamos la entrega.',
        'No envíes reportes falsos ni datos o fotos de otras personas sin permiso.',
        'El equipo puede no publicar o retirar lo que haga daño.',
        'Tus derechos según la ley ecuatoriana se mantienen siempre.',
      ]}
      sections={SECTIONS}
    />
  );
}
