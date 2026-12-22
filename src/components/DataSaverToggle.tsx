import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import {
  connectionPrefersSaveData,
  readDataSaverPreference,
  resolveDataSaverActive,
  writeDataSaverPreference,
  type DataSaverPreference,
} from '../lib/dataSaver';
import { pushToast } from '../lib/toastBus';

export default function DataSaverToggle({ compact = false }: { compact?: boolean }) {
  const [preference, setPreference] = useState<DataSaverPreference>('auto');
  const [active, setActive] = useState(false);

  useEffect(() => {
    const sync = () => {
      const next = readDataSaverPreference();
      setPreference(next);
      setActive(resolveDataSaverActive(next));
    };
    sync();
    window.addEventListener('ayudaec-data-saver-change', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('ayudaec-data-saver-change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const cycle = () => {
    const order: DataSaverPreference[] = ['auto', 'on', 'off'];
    const next = order[(order.indexOf(preference) + 1) % order.length];
    writeDataSaverPreference(next);
    setPreference(next);
    const nowActive = resolveDataSaverActive(next);
    setActive(nowActive);
    pushToast({
      title: nowActive ? 'Modo ahorro de datos activo' : 'Carga de fotos habilitada',
      detail:
        next === 'auto'
          ? connectionPrefersSaveData()
            ? 'El navegador pidió ahorrar datos. Las fotos se cargan bajo demanda.'
            : 'Se respeta la preferencia del navegador. Las fotos federadas pueden cargarse.'
          : nowActive
            ? 'Las fotos federadas quedan bajo demanda para conexiones limitadas.'
            : 'Las miniaturas federadas se cargan de forma diferida.',
      tone: 'info',
    });
    window.dispatchEvent(new Event('ayudaec-data-saver-change'));
  };

  const label =
    preference === 'on'
      ? 'Ahorro de datos: sí'
      : preference === 'off'
        ? 'Ahorro de datos: no'
        : active
          ? 'Ahorro de datos: auto'
          : 'Fotos: auto';

  return (
    <button
      type="button"
      onClick={cycle}
      aria-pressed={active}
      title="Modo ahorro de datos y carga de fotos bajo demanda"
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer whitespace-nowrap"
    >
      <ImageOff className="h-3.5 w-3.5" aria-hidden="true" />
      <span className={compact ? 'sr-only sm:not-sr-only' : ''}>{label}</span>
    </button>
  );
}
