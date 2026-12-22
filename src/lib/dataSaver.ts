const STORAGE_KEY = 'ayudaec_data_saver';

export type DataSaverPreference = 'auto' | 'on' | 'off';

export function readDataSaverPreference(): DataSaverPreference {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'on' || raw === 'off' || raw === 'auto') return raw;
  } catch {
    /* localStorage may be blocked */
  }
  return 'auto';
}

export function writeDataSaverPreference(value: DataSaverPreference): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    /* ignore quota / privacy mode */
  }
}

export function connectionPrefersSaveData(): boolean {
  if (typeof navigator === 'undefined') return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(connection?.saveData);
}

export function resolveDataSaverActive(preference: DataSaverPreference = readDataSaverPreference()): boolean {
  if (preference === 'on') return true;
  if (preference === 'off') return false;
  return connectionPrefersSaveData();
}
