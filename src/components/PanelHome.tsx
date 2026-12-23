import { AlertTriangle, CalendarClock, ChevronRight, Cpu, Download, GitBranch, HandHeart, HeartHandshake, MapPin, ShieldCheck, Users, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, Page, Section } from './ui/admin';

const GROUPS: { title: string; items: [hash: string, icon: LucideIcon, name: string, about: string][] }[] = [
  {
    title: 'Ver qué está pasando',
    items: [
      ['centros', MapPin, 'Centros y mapa', 'Centros de acopio y albergues, con dirección y horario'],
      ['danos', AlertTriangle, 'Vías y alertas', 'Vías cerradas, daños, alertas y noticias'],
      ['timeline', CalendarClock, 'Cronología', 'Lo que se publicó hasta el 22 de diciembre, en orden y con su fuente'],
      ['verificacion', ShieldCheck, 'Verificación', 'Qué fuentes y noticias se han comprobado'],
    ],
  },
  {
    title: 'Participar',
    items: [
      ['personas', HeartHandshake, 'Personas y mascotas', 'Buscar a alguien o avisar que lo encontraste'],
      ['donaciones', HandHeart, 'Donaciones', 'Registrar lo que donas y seguir su entrega'],
      ['voluntarios', Users, 'Voluntarios', 'Inscribirte y anotar lo que hiciste'],
    ],
  },
  {
    title: 'Usar los datos',
    items: [
      ['datos', Download, 'Descargar los datos', 'Todo en una hoja, con fecha y fuente'],
      ['ontologia', GitBranch, 'Tipos de datos', 'Qué se registra y cómo se conecta'],
      ['api', Cpu, 'API y MCP', 'Conectar otros sistemas'],
    ],
  },
];

/** Inicio del panel para quien no ha entrado con credencial: qué puede ver y hacer. */
export default function PanelHome({ onOpenSession, children }: { onOpenSession: () => void; children: ReactNode }) {
  return (
    <Page>
      {GROUPS.map((group) => (
        <Section key={group.title} title={group.title}>
          <ul className="adm-list" aria-label={group.title}>
            {group.items.map(([hash, Icon, name, about]) => (
              <li className="adm-row" key={hash}>
                <a className="adm-row__head" href={`#${hash}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                  <Icon size={24} strokeWidth={2} aria-hidden="true" />
                  <span className="adm-row__text">
                    <span className="adm-row__title">{name}</span>
                    <span className="adm-row__meta">{about}</span>
                  </span>
                  <ChevronRight size={22} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </Section>
      ))}
      <Section title="¿Eres del equipo?" hint="Los pedidos de ayuda y los datos personales son privados. Solo se ven con una credencial.">
        <div className="adm-actions"><Button variant="quiet" onClick={onOpenSession}>Entrar</Button></div>
      </Section>
      {children}
    </Page>
  );
}
