const STORAGE_KEY = 'ayudaec_data_saver';

export type DataSaverPreference = 'auto' | 'on' | 'off';

let memoryPreference: DataSaverPreference | null = null;

function isPreference(value: string | null): value is DataSaverPreference {
  return value === 'on' || value === 'off' || value === 'auto';
}

export function readDataSaverPreference(): DataSaverPreference {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (isPreference(raw)) {
      memoryPreference = raw;
      return raw;
    }
  } catch {
    /* localStorage may be blocked; keep the in-memory value */
    if (memoryPreference) return memoryPreference;
    return 'auto';
  }
  return memoryPreference || 'auto';
}

export function writeDataSaverPreference(value: DataSaverPreference): void {
  memoryPreference = value;
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    /* keep the in-memory preference when persistence is blocked */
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
