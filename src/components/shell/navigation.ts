import {
  Activity,
  AlertTriangle,
  BookOpen,
  CalendarClock,
  Cpu,
  FileCode2,
  GitBranch,
  HandHeart,
  HeartHandshake,
  House,
  KeyRound,
  LayoutDashboard,
  MapPin,
  Megaphone,
  Network,
  QrCode,
  ShieldCheck,
  Users,
} from 'lucide-react';

export type WorkspaceView =
  | 'home'
  | 'overview'
  | 'intake'
  | 'timeline'
  | 'centers'
  | 'infra'
  | 'donate'
  | 'volunteers'
  | 'verification'
  | 'paquidermus'
  | 'mesh'
  | 'federated'
  | 'ontology'
  | 'reunification'
  | 'reports'
  | 'stack'
  | 'api';

export interface NavItem {
  id: WorkspaceView;
  label: string;
  icon: typeof Activity;
}

export interface NavGroup {
  id: string;
  label: string;
  /** Los grupos técnicos empiezan plegados para no competir con las tareas de emergencia. */
  collapsible?: boolean;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'help',
    label: 'Ayuda',
    items: [
      { id: 'home', label: 'Inicio', icon: House },
      { id: 'centers', label: 'Centros y mapa', icon: MapPin },
      { id: 'infra', label: 'Vías y alertas', icon: AlertTriangle },
      { id: 'intake', label: 'Reportar', icon: Megaphone },
      { id: 'donate', label: 'Donar', icon: HandHeart },
      { id: 'volunteers', label: 'Voluntarios', icon: Users },
    ],
  },
  {
    id: 'follow',
    label: 'Seguimiento',
    items: [
      { id: 'timeline', label: 'Línea de tiempo', icon: CalendarClock },
      { id: 'verification', label: 'Verificar información', icon: ShieldCheck },
      { id: 'reunification', label: 'Personas y mascotas', icon: HeartHandshake },
    ],
  },
  {
    id: 'team',
    label: 'Equipo técnico',
    collapsible: true,
    items: [
      { id: 'overview', label: 'Panel de gestión', icon: LayoutDashboard },
      { id: 'reports', label: 'Informes .lnd', icon: FileCode2 },
      { id: 'mesh', label: 'Offline, UCAN y QR', icon: QrCode },
      { id: 'paquidermus', label: 'Paquidermus y A2A', icon: KeyRound },
      { id: 'federated', label: 'Arquitectura federada', icon: Network },
      { id: 'ontology', label: 'Ontología y Atlas', icon: GitBranch },
      { id: 'stack', label: 'Stack y docs', icon: BookOpen },
      { id: 'api', label: 'API y MCP', icon: Cpu },
    ],
  },
];

/** Las cuatro tareas que más se repiten en el teléfono; el resto vive en «Más». */
export const MOBILE_TABS: NavItem[] = [
  { id: 'home', label: 'Inicio', icon: House },
  { id: 'centers', label: 'Centros', icon: MapPin },
  { id: 'intake', label: 'Reportar', icon: Megaphone },
  { id: 'infra', label: 'Vías', icon: AlertTriangle },
];
