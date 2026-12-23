import type { QuickReportKind } from '../types/quickReports';

export const MAX_AGE_MS = 24 * 60 * 60 * 1000;
export interface ReportPayload {
  kind: QuickReportKind;
  topic: string;
  province: string;
  place: string;
  details: string;
  phone: string;
  latitude?: number;
  longitude?: number;
  photos: string[];
  lopdp_consent_accepted: true;
  idempotency_key: string;
}

export interface OutboxItem {
  key: string;
  kind: QuickReportKind;
  createdAt: number;
  attempts: number;
  status: 'pending' | 'sending' | 'failed' | 'sent' | 'expired';
  retryAt: number;
  error?: 'network' | 'busy' | 'rejected' | 'unreadable' | 'unconfirmed';
  receipt?: { id: string; noPhotos: boolean };
}

export interface ReportStore {
  insert(payload: ReportPayload, now: number): Promise<void>;
  list(): Promise<OutboxItem[]>;
  read(key: string): Promise<ReportPayload>;
  // En una sola transacción. Sin registro o sin cambio devuelve undefined, al borrar devuelve null.
  change(key: string, update: (item: OutboxItem) => OutboxItem | null | undefined): Promise<OutboxItem | null | undefined>;
}
