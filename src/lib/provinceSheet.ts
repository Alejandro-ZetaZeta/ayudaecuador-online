import { EMERGENCY_ALERT_LABELS, type PreviewCenter } from '../types/sitedeck';
import { formatAbsoluteGuayaquil, normalizeText, type SituationAlert, type SituationRoad } from './situation';

type SheetCenter = Pick<PreviewCenter, 'name' | 'canton' | 'address_line' | 'operating_hours' | 'operational_status'>;
type SheetRoad = Pick<SituationRoad, 'title' | 'status' | 'alternateRoute' | 'updatedAt'>;
type SheetAlert = Pick<SituationAlert, 'title' | 'level' | 'verified' | 'updatedAt'>;

export interface ProvinceSheetInput {
  province: string;
  now: Date;
  siteUrl: string;
  centers: SheetCenter[];
  /** null si no se pudo consultar: la hoja no debe dar a entender que no hay cierres. */
  roads: SheetRoad[] | null;
  alerts: SheetAlert[] | null;
}

export interface ProvinceSheet {
  title: string;
  issued: string;
  emergency: string;
  sections: Array<{ title: string; items: string[]; note: string }>;
  footer: string;
}

const CENTER_STATUS_NOTE: Partial<Record<PreviewCenter['operational_status'], string>> = {
  casi_lleno: ' (casi lleno)',
  saturado: ' (lleno)',
  reubicado: ' (cambió de lugar)',
};

/** Une frases con un solo punto final cada una. */
function sentences(...parts: Array<string | null | undefined>): string {
  return parts
    .filter((part): part is string => Boolean(part?.trim()))
    .map((part) => `${part.trim().replace(/\.+$/, '')}.`)
    .join(' ');
}

function centerPlace({ name, address_line, canton }: SheetCenter): string {
  return normalizeText(`${name} ${address_line}`).includes(normalizeText(canton)) ? address_line : `${address_line}, ${canton}`;
}

function dataDate(iso: string): string {
  return `Dato del ${formatAbsoluteGuayaquil(new Date(iso))}`;
}

/** La hoja se lee horas después de enviada, así que cada dato lleva su fecha y no «hace 3 h». */
export function buildProvinceSheet({ province, now, siteUrl, centers, roads, alerts }: ProvinceSheetInput): ProvinceSheet {
  return {
    title: `Ayuda en ${province}`,
    issued: `Hoja del ${formatAbsoluteGuayaquil(now)} (hora de Ecuador)`,
    emergency: 'Emergencias: llama al 911',
    sections: [
      {
        title: 'Vías y puentes afectados',
        items: (roads ?? []).map((road) =>
          sentences(
            `${road.title}${road.status === 'reportado' ? ' (por confirmar)' : ''}`,
            dataDate(road.updatedAt),
            road.alternateRoute && `Ruta alterna: ${road.alternateRoute}`
          )
        ),
        note: !roads
          ? 'No pudimos consultar las vías. No significa que estén abiertas.'
          : roads.length === 0
            ? 'No hay cierres registrados. Confirma el estado de la vía antes de viajar.'
            : 'Confirma el estado de la vía antes de viajar.',
      },
      {
        title: 'Alertas',
        items: (alerts ?? []).map((alert) =>
          sentences(
            `${EMERGENCY_ALERT_LABELS[alert.level]}: ${alert.title}${alert.verified ? '' : ' (en monitoreo)'}`,
            dataDate(alert.updatedAt)
          )
        ),
        note: !alerts
          ? 'No pudimos consultar las alertas. Sigue las indicaciones de las autoridades.'
          : alerts.length === 0
            ? 'No hay alertas registradas. Eso no descarta un riesgo.'
            : 'Sigue las indicaciones de las autoridades.',
      },
      {
        title: `Puntos de donación (${centers.length})`,
        items: centers.map((center) =>
          sentences(
            `${center.name}${CENTER_STATUS_NOTE[center.operational_status] ?? ''}: ${centerPlace(center)}`,
            center.operating_hours
          )
        ),
        note: centers.length === 0 ? 'Todavía no hay puntos registrados.' : 'Confirma que el punto esté abierto antes de ir.',
      },
    ],
    footer: `La situación pudo cambiar. Datos al día: ${siteUrl}`,
  };
}

/** Texto para mensajería: WhatsApp muestra en negrita lo que va entre asteriscos. */
export function sheetToText(sheet: ProvinceSheet): string {
  const blocks = [
    [`*${sheet.title}*`, sheet.issued],
    [`*${sheet.emergency}*`],
    ...sheet.sections.map((section) => [`*${section.title}*`, ...section.items.map((item) => `• ${item}`), section.note]),
    [sheet.footer],
  ];
  return blocks.map((lines) => lines.join('\n')).join('\n\n');
}

export function whatsAppUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
