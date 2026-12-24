import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Download, Plus, ThumbsUp } from 'lucide-react';
import {
  Actions, Button, ButtonLink, Choices, CopyButton, DataTable, Empty, Facts, Fields, List, LoadError, More, OutLink, Page, Row, Section, SelectField, Status, TextAreaField, TextField,
} from './ui/admin';
import { EXTENSION_CONTRACT_SNIPPET, listExtensions, PLUGIN_HOOKS } from '../extensions/registry';
import LegalLine from '../public/LegalLine';
import ConsentCheck from './ui/ConsentCheck';

interface CommunityIdea {
  id: string;
  code: string;
  title: string;
  summary: string;
  category: string;
  status: 'idea_propuesta' | 'en_evaluacion' | 'planificada' | 'en_desarrollo' | 'completada' | 'descartada';
  rationale: string;
  author_label: string;
  votes: number;
  created_at: string;
}

const STACK_TABLE: Array<{
  feature: string;
  stack: string;
  purpose: string;
  why: string;
  avoided: string;
}> = [
  {
    feature: 'Interfaz web y accesibilidad',
    stack: 'React 19 + TypeScript + Tailwind CSS v4',
    purpose: 'Experiencia clara para ciudadanía, PC y móvil con temas Papel / Sepia / Carbón independientes del sistema.',
    why: 'Permite componentes modulares, alto contraste controlado y bajo cansancio visual.',
    avoided: 'No depender del modo oscuro del SO ni mezclar estilos CSS dispersos.',
  },
  {
    feature: 'Operación sin conexión (PWA)',
    stack: 'vite-plugin-pwa (Workbox) + colas localStorage',
    purpose: 'Instalar la app y registrar reportes o escaneos QR en zonas sin señal.',
    why: 'Sincronización diferida con Idempotency-Key evita perder datos o duplicar registros.',
    avoided: 'No exigir apps nativas pesadas ni tiendas cerradas en emergencias.',
  },
  {
    feature: 'Directorio oficial y mapa',
    stack: 'Leaflet + OpenStreetMap + PDF MTDH 2026 + GeoJSON',
    purpose: 'Mostrar primero los 53 puntos públicos del Estado, luego empresas y ONG/ciudadanía.',
    why: 'Complementa al Estado sin quitarle protagonismo y permite rutas vehiculares.',
    avoided: 'No inventar centros falsos ni ocultar la fuente oficial gob.ec.',
  },
  {
    feature: 'Noticias y alertas RSS',
    stack: 'Express + parser XML seguro (13 feeds verificados)',
    purpose: 'Unificar fuentes públicas (SNGR, ECU 911, MTDH, MSP, INAMHI, Defensa, Presidencia) y medios privados.',
    why: 'RSS abierto funciona sin algoritmos opacos y permite puentes opcionales (FreshRSS/RSSHub).',
    avoided: 'No incrustar scrapers frágiles ni exponer claves en el navegador.',
  },
  {
    feature: 'Gobernanza y seguridad',
    stack: 'Cifrado AES-256-GCM + cadena SHA-256 + canal interno',
    purpose: 'Aprobar entidades antes de asignar gestores y evitar estafas por WhatsApp/teléfonos expuestos.',
    why: 'Toda acción queda auditada con marca de tiempo, rol e IP enmascarada.',
    avoided: 'No publicar teléfonos personales ni dejar que la IA apruebe sola.',
  },
  {
    feature: 'Entregas QR e informes .lnd',
    stack: 'QR SVG + redir.page opcional + Paquidermus .lnd',
    purpose: 'Confirmar recepciones físicas con firma/foto SHA-256 y exportar informes abiertos.',
    why: 'Elimina entregas ambiguas y habilita integración con Excel, QGIS, n8n y MCP.',
    avoided: 'No usar hojas de cálculo manuales sin trazabilidad ni formatos propietarios.',
  },
  {
    feature: 'Personas y mascotas (Fase 2)',
    stack: 'Módulo aislado (sin tablas compartidas)',
    purpose: 'Coincidencias visuales/descriptivas con verificación humana obligatoria.',
    why: 'Máxima protección LOPDP para menores, personas vulnerables y mascotas.',
    avoided: 'No compartir datos con feeds públicos, QR externos ni analíticas.',
  },
  {
    feature: 'Despliegue portable (GAD)',
    stack: 'Docker Compose / Node.js 24 + Express',
    purpose: 'Levantar una copia local ligera en municipios o comunidades sin internet estable.',
    why: 'Cero dependencias obligatorias de terceros para operar localmente.',
    avoided: 'No requerir múltiples clústeres complejos para una emergencia cantonal.',
  },
];

const STATUS_LABELS: Record<CommunityIdea['status'], string> = {
  idea_propuesta: 'Propuesta',
  en_evaluacion: 'En evaluación',
  planificada: 'Planificada',
  en_desarrollo: 'En desarrollo',
  completada: 'Lista',
  descartada: 'Descartada',
};

const PRE = 'bg-[var(--pub-sunken)] p-4 rounded-lg overflow-auto text-sm';

const CATEGORY_LABELS: Record<string, string> = {
  rss_fuentes: 'Noticias y fuentes',
  mapa_gis: 'Mapa',
  offline_pwa: 'Uso sin conexión',
  donaciones_qr: 'Donaciones y QR',
  accesibilidad: 'Accesibilidad e idiomas',
  integraciones_api: 'Conexión con otros sistemas',
  seguridad_lopdp: 'Seguridad y privacidad',
};

const EXTERNAL: [string, string, string][] = [
  ['AG2 (ag2ai/ag2)', 'Opcional en VPS Easypanel', 'AG2 v1.0+ con MCPToolkit de solo lectura; cero auto-aprobación.'],
  ['Ingot UI / Loopo', 'Loopo MIT / otros Pro', 'Referencia de diseño cálido; token MCP solo en .env local (50 calls/día).'],
  ['Deft MCP', 'Solo desarrollo', 'Guías SKILL.md de UI; no requerido en producción.'],
  ['Open AI Index', 'Referencia', 'Comparador semanal de modelos para optimizar costos.'],
  ['FreeSVGIcons', 'Uso selectivo build-time', 'Revisar licencia por pack; nunca permitir SVG subidos por usuarios.'],
  ['fiscalbase/sealbound', 'Adaptado (recibos HMAC)', 'Sellos SHA-256 + HMAC encadenados en bitácora de voluntarios para evitar robo de autoría.'],
  ['webxtract.taekim.dev', 'Adaptado en TS puro', 'Extractor HTML/texto sin navegador ni Puppeteer (/api/v1/extract/clean) con redacción PII.'],
  ['MapLarge/flat-file-feeds', 'Adoptado', 'Endpoints planos CSV RFC 4180 seguros (/api/v1/public/centers.csv y activities.csv).'],
  ['VerifiedJoseph/vigilant', 'Adoptado (compatible)', 'JSON Feed 1.1 (/alerts.json) + manifiesto SHA-256 (/feeds-manifest.json) para ntfy/Gotify.'],
  ['alibaba/zvec', 'Adaptado (in-process)', 'Índice de búsqueda en memoria sin demonio C++ externo, apto para cPanel y Cloud Run.'],
  ['gogoymh/auto-ontology-mcp', 'Adaptado (ontología)', 'Expansión semántica humanitaria Ecuador en /api/v1/search/semantic (sin exponer BD).'],
  ['RSS-Bridge / aggregator', 'Conector externo opcional', 'Útil en VPS propio para fuentes sin RSS nativo; nunca dentro del hosting compartido.'],
  ['duozokker/bridge-anything', 'Patrón para GAD externos', 'Guía opcional para conectar ERPs heredados municipales vía REST/MCP de solo lectura.'],
  ['krishpranav/socialosint', 'Descartado (LOPDP)', 'Búsqueda de correos/filtraciones sociales choca con ética humanitaria y LOPDP Ecuador.'],
  ['liamjogal/atlas', 'Descartado', 'Terreno 3D OpenGL innecesario para directorios rápidos offline en móvil.'],
];

export default function CommunityRoadmapHub() {
  const [section, setSection] = useState<'stack' | 'roadmap' | 'extensions' | 'architecture'>('roadmap');
  const [ideas, setIdeas] = useState<CommunityIdea[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [proposing, setProposing] = useState(false);
  const [failed, setFailed] = useState(false);

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [category, setCategory] = useState('rss_fuentes');
  const [author, setAuthor] = useState('');
  const [consent, setConsent] = useState(false);
  const [notice, setNotice] = useState('');

  const extensions = listExtensions();

  const loadIdeas = useCallback(async () => {
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const res = await fetch(`/api/v1/community/ideas${qs}`);
      if (!res.ok) throw new Error();
      const d = (await res.json()) as { ideas?: CommunityIdea[] };
      setIdeas(d.ideas || []);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadIdeas();
  }, [loadIdeas]);

  const handleSubmitIdea = async (e: FormEvent) => {
    e.preventDefault();
    setNotice('');
    try {
    const res = await fetch('/api/v1/community/ideas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, summary, category, author_label: author, lopdp_consent_accepted: consent }),
    });
    const d = (await res.json()) as { idea?: CommunityIdea; error?: string };
    if (!res.ok) {
      setNotice(d.error || 'No se pudo enviar la propuesta.');
      return;
    }
    setTitle('');
    setSummary('');
    setConsent(false);
    setProposing(false);
    setNotice(`Recibimos tu idea con el código ${d.idea?.code}. Sale en la lista cuando el equipo la revise.`);
    void loadIdeas();
    } catch {
      setNotice('Sin conexión. Tu idea no se envió; inténtalo otra vez.');
    }
  };

  const handleVote = async (id: string) => {
    const res = await fetch(`/api/v1/community/ideas/${encodeURIComponent(id)}/vote`, {
      method: 'POST',
    });
    if (res.ok) void loadIdeas();
    else setNotice(((await res.json().catch(() => ({}))) as { error?: string }).error || 'No se pudo registrar tu apoyo.');
  };

  return (
    <Page>
      <Choices
        label="Qué quieres ver"
        value={section}
        onChange={setSection}
        options={[
          { id: 'roadmap', label: 'Ideas' },
          { id: 'stack', label: 'Decisiones' },
          { id: 'extensions', label: 'Extensiones' },
          { id: 'architecture', label: 'Reglas técnicas' },
        ]}
      />

      {section === 'roadmap' && (
        <Section
          title="Ideas para mejorar"
          hint="Apoya las que te sirvan o propón una nueva."
          actions={!proposing && <Button icon={Plus} onClick={() => { setProposing(true); setNotice(''); }}>Proponer idea</Button>}
        >
          {notice && <p role="status">{notice}</p>}
          {proposing && (
            <form onSubmit={handleSubmitIdea}>
              <Fields two>
                <TextField label="Tu idea en una frase" required value={title} onChange={(e) => setTitle(e.target.value)} />
                <SelectField label="Tema" value={category} onChange={(e) => setCategory(e.target.value)}>
                  {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </SelectField>
                <div className="adm-wide"><TextAreaField label="Qué problema resuelve" required rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} /></div>
                <TextField label="Tu nombre o grupo (opcional)" hint="Se publica junto a la idea." value={author} onChange={(e) => setAuthor(e.target.value)} />
                <div className="adm-wide">
                  <ConsentCheck use="publicar tu idea y el nombre o grupo que escribas" checked={consent} onChange={setConsent} />
                </div>
                <div className="adm-wide">
                  <LegalLine />
                  <Actions>
                    <Button type="submit">Enviar idea</Button>
                    <Button variant="quiet" onClick={() => setProposing(false)}>Cancelar</Button>
                  </Actions>
                </div>
              </Fields>
            </form>
          )}
          <Fields two>
            <SelectField label="Mostrar" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Todas</option>
              {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </SelectField>
          </Fields>
          {failed ? <LoadError what="las ideas" onRetry={() => void loadIdeas()} /> : ideas.length === 0 ? <Empty title="No hay ideas con ese estado" /> : (
            <List label="Ideas">
              {ideas.map((idea) => (
                <Row
                  key={idea.id}
                  title={idea.title}
                  meta={idea.summary}
                  aside={<Status tone={idea.status === 'completada' ? 'success' : idea.status === 'en_desarrollo' ? 'info' : 'neutral'}>{STATUS_LABELS[idea.status]}</Status>}
                  actions={idea.status !== 'descartada' && idea.status !== 'completada' && (
                    <Button variant="quiet" compact icon={ThumbsUp} onClick={() => void handleVote(idea.id)}>Apoyar ({idea.votes})</Button>
                  )}
                >
                  <Facts items={[['Por qué', idea.rationale], ['Tema', CATEGORY_LABELS[idea.category] ?? idea.category], ['Propuesta por', idea.author_label], ['Apoyos', idea.votes], ['Código', idea.code]]} />
                </Row>
              ))}
            </List>
          )}
        </Section>
      )}

      {section === 'stack' && (
        <Section title="Por qué se hizo así" hint="Léelo antes de proponer algo que ya se descartó.">
          <List label="Decisiones">
            {STACK_TABLE.map((row) => (
              <Row key={row.feature} title={row.feature} meta={row.purpose}>
                <Facts items={[['Se usa', row.stack], ['Por qué', row.why], ['Qué se evitó', row.avoided]]} />
              </Row>
            ))}
          </List>
        </Section>
      )}

      {section === 'extensions' && (
        <Section title="Extensiones" hint="Módulos que se suman sin tocar lo principal.">
          <List label="Extensiones">
            {extensions.map((ext) => (
              <Row key={ext.id} title={ext.name} meta={ext.description} aside={<Status tone={ext.status === 'active' ? 'success' : 'neutral'}>{ext.status === 'active' ? 'Activa' : 'Busca quien la haga'}</Status>}>
                <Facts items={[['Archivo', <code key="e">{ext.entry_hint}</code>], ['Requisitos', ext.security_requirements.join('; ')], ['Tipo', ext.kind], ['Versión', ext.version]]} />
              </Row>
            ))}
          </List>
          <More summary="Crear una extensión">
            <p>Regístrala en <code>src/extensions/registry.ts</code> con este formato.</p>
            <pre className={PRE}>{EXTENSION_CONTRACT_SNIPPET}</pre>
            <div><CopyButton value={EXTENSION_CONTRACT_SNIPPET}>Copiar formato</CopyButton></div>
          </More>
        </Section>
      )}

      {section === 'architecture' && (
        <>
          <Section title="Dónde se conecta una extensión" hint="Ninguna puede ver Personas y mascotas ni aprobar en lugar de una persona.">
            <DataTable
              label="Puntos de conexión (hooks)"
              rows={PLUGIN_HOOKS}
              rowKey={(h) => h.name}
              columns={[
                { head: 'Punto (hook)', cell: (h) => <code style={{ overflowWrap: 'anywhere' }}>{h.name}</code> },
                { head: 'Cuándo', cell: (h) => h.trigger },
                { head: 'Puede', cell: (h) => h.allowed },
                { head: 'Límite', cell: (h) => h.hard_guardrail },
              ]}
            />
            <Actions>
              <OutLink href="/docs/ARQUITECTURA_PLUGINS_MCP_RBAC.md">Guía completa</OutLink>
              <OutLink href="/api/v1/architecture/plugins.json">plugins.json</OutLink>
            </Actions>
          </Section>
          <Section title="Más detalles">
            <More summary="Instalar el puente Python en cPanel">
              <p>En un hosting compartido solo corren <code>passenger_wsgi.py</code> y <code>app.py</code>. El trabajador AG2 va aparte, en un servidor propio.</p>
              <Facts
                items={[
                  ['Python version', '3.11 o superior'],
                  ['Application root', 'ayuda_python_bridge'],
                  ['Application URL', 'py.ayudaecuador.online (o /py)'],
                  ['Application startup file', 'passenger_wsgi.py'],
                  ['Application Entry point', 'application'],
                ]}
              />
              <Actions>
                {['passenger_wsgi.py', 'app.py', 'ag2_triage_worker.py', 'README_CPANEL_PYTHON_AG2.md'].map((f) => (
                  <ButtonLink key={f} variant="quiet" compact icon={Download} href={`/portable/cpanel-python/${f}`} download={f}>{f === 'README_CPANEL_PYTHON_AG2.md' ? 'Instrucciones' : f}</ButtonLink>
                ))}
              </Actions>
            </More>
            <More summary="Herramientas externas evaluadas">
              <p>Las claves privadas nunca se guardan en el código, en Git ni en el navegador.</p>
              <DataTable
                label="Herramientas evaluadas"
                rows={EXTERNAL}
                rowKey={(r) => r[0]}
                columns={[{ head: 'Herramienta', cell: (r) => <strong>{r[0]}</strong> }, { head: 'Decisión', cell: (r) => r[1] }, { head: 'Nota', cell: (r) => r[2] }]}
              />
            </More>
          </Section>
        </>
      )}
    </Page>
  );
}
