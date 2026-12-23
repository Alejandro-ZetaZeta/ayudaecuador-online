import crypto from 'node:crypto';
import type { PreviewCenter, RegisteredEmergency, FactCheckItem } from '../src/types/sitedeck.ts';
import type { CuratedTimelineRecord } from './elNino2026Seed.ts';
import { buildLndCentersFeed, buildOfflinePackLnd, type VolunteerPackStats } from './lndPack.ts';

export interface PaquidermusSyncDocument {
  filename: string;
  body: string;
  bytes: number;
  sha256: string;
}

function toDocument(filename: string, body: string): PaquidermusSyncDocument {
  return {
    filename,
    body,
    bytes: Buffer.byteLength(body, 'utf8'),
    sha256: crypto.createHash('sha256').update(body, 'utf8').digest('hex'),
  };
}

export function buildPaquidermusSyncDocuments(input: {
  centers: PreviewCenter[];
  emergencies: RegisteredEmergency[];
  elNinoRecords: CuratedTimelineRecord[];
  factChecks: FactCheckItem[];
  volunteerStats: VolunteerPackStats;
  cutoff: string;
}): PaquidermusSyncDocument[] {
  const centersDoc = buildLndCentersFeed(input.centers, input.cutoff);
  const relevantPack = buildOfflinePackLnd({
    ...input,
    relevantOnly: true,
  });
  return [
    toDocument('centers.lnd', centersDoc),
    toDocument('offline-pack.lnd', relevantPack),
  ];
}
