import { useEffect, useState } from 'react';
import { resolveDataSaverActive } from '../lib/dataSaver';

export function useDataSaver(): boolean {
  const [active, setActive] = useState(() =>
    typeof window === 'undefined' ? false : resolveDataSaverActive()
  );

  useEffect(() => {
    const sync = () => setActive(resolveDataSaverActive());
    window.addEventListener('ayudaec-data-saver-change', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('ayudaec-data-saver-change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return active;
}
