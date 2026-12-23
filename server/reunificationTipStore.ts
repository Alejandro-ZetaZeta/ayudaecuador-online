import crypto from 'node:crypto';
import { accessSync, constants, mkdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import type { PendingTip, SightingTip, TipReceipt } from '../src/types/reunificationTip.ts';
import { isPersistenceEnabled, savePersisted } from './persistence.ts';

const FILE = 'phase2-tips';
const RETENTION = 24 * 60 * 60 * 1000;
const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

interface Entry extends PendingTip {
  receipt_hash: string;
  recipient: string;
  receipt: TipReceipt;
  tip?: SightingTip;
  accesses: { at: string; purpose: string; recipient: string }[];
}

export function configuredInbox() {
  const receiver = process.env.PHASE2_TIP_RECEIVER?.trim();
  const digest = process.env.PHASE2_TIP_TOKEN_SHA256?.trim();
  const key = process.env.PHASE2_CONTACT_KEY?.trim();
  const root = process.env.PERSISTENCE_DIR?.trim();
  if (!isPersistenceEnabled() || !root || !receiver || receiver.length > 100 || !digest
    || !/^[a-f0-9]{64}$/.test(digest) || !key || key.length < 32) return null;
  try {
    try {
      if (!statSync(root).isDirectory()) throw new Error('La raíz de persistencia no es un directorio.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      mkdirSync(root, { recursive: true, mode: 0o700 });
      if (!statSync(root).isDirectory()) throw new Error('La raíz de persistencia no es un directorio.');
    }
    accessSync(root, constants.R_OK | constants.W_OK);
  } catch {
    throw new Error('La raíz de persistencia de la bandeja no está disponible.');
  }
  for (const dir of ['dist', 'public']) {
    const relative = path.relative(path.resolve(dir), path.resolve(root));
    if (relative !== '..' && !relative.startsWith('..' + path.sep)) return null;
  }
  return new TipInbox(receiver, digest, key, root);
}

// La aplicación usa un único escritor por PERSISTENCE_DIR. Cada operación lee,
// verifica y reemplaza el archivo sin ceder el control entre esos pasos.
export class TipInbox {
  readonly receiver: string;
  private readonly credential: Buffer;
  private readonly recipient: string;
  private readonly key: Buffer;
  private readonly root: string;
  private readonly file: string;

  constructor(receiver: string, digest: string, secret: string, root: string) {
    this.receiver = receiver;
    this.credential = Buffer.from(digest, 'hex');
    this.recipient = sha256(receiver + ':' + digest);
    this.key = Buffer.from(crypto.hkdfSync('sha256', secret, '', 'ayudaec:phase2:tips:v1', 32));
    this.root = path.resolve(root);
    this.file = path.resolve(root, FILE + '.json');
  }

  storageAvailable() {
    try {
      return statSync(this.root).isDirectory() && accessSync(this.root, constants.R_OK | constants.W_OK) === undefined;
    } catch {
      return false;
    }
  }

  authorized(token: string) {
    return crypto.timingSafeEqual(this.credential, Buffer.from(sha256(token), 'hex'));
  }

  private load(): Entry[] {
    let raw: string;
    try {
      raw = readFileSync(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    // Un archivo ilegible o una clave distinta deben bloquear toda escritura.
    const envelope = JSON.parse(raw);
    if (envelope.version !== 1) throw new Error('Versión de bandeja desconocida.');
    const { iv, tag, ciphertext } = envelope.data;
    const cipher = crypto.createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'));
    cipher.setAuthTag(Buffer.from(tag, 'base64'));
    const text = Buffer.concat([cipher.update(Buffer.from(ciphertext, 'base64')), cipher.final()]);
    return JSON.parse(text.toString('utf8'));
  }

  private save(entries: Entry[]) {
    if (!entries.length) {
      unlinkSync(this.file);
      return;
    }
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(entries), 'utf8'), cipher.final()]);
    if (!isPersistenceEnabled() || !savePersisted(FILE, {
      iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64'),
    })) throw new Error('Error de almacenamiento.');
  }

  current(now = Date.now()) {
    const all = this.load();
    const entries = all.filter(e => Date.parse(e.expires_at) > now);
    if (all.length !== entries.length) this.save(entries);
    return entries;
  }

  submit(secret: string, tip: SightingTip) {
    const now = Date.now();
    const entries = this.current(now);
    const hash = sha256(secret);
    const previous = entries.find(e => e.receipt_hash === hash);
    if (previous) {
      if (previous.tip && JSON.stringify(tip) !== JSON.stringify(previous.tip)) return null;
      return { created: false, receipt: previous.receipt };
    }
    if (entries.length >= 1000) throw new Error('Bandeja llena.');
    const saved_at = new Date(now).toISOString();
    const expires_at = new Date(now + RETENTION).toISOString();
    const receipt: TipReceipt = { state: 'saved', receiver: this.receiver, saved_at, expires_at };
    entries.push({
      id: crypto.randomUUID(), receipt_hash: hash, recipient: this.recipient,
      tip, accesses: [], saved_at, expires_at, receipt,
    });
    this.save(entries);
    return { created: true, receipt };
  }

  status(secret: string, withdraw = false) {
    const entries = this.current();
    const hash = sha256(secret);
    const entry = entries.find(e => e.receipt_hash === hash);
    if (entry && withdraw && entry.tip) {
      delete entry.tip;
      entry.receipt.state = 'withdrawn';
      this.save(entries);
    }
    return entry?.receipt;
  }

  pending(): PendingTip[] {
    return this.current().filter(e => e.recipient === this.recipient && e.tip)
      .map(({ id, saved_at, expires_at }) => ({ id, saved_at, expires_at }));
  }

  read(id: string, purpose: string) {
    const entries = this.current();
    const entry = entries.find(e => e.id === id && e.recipient === this.recipient && e.tip);
    if (!entry) return;
    entry.accesses.push({ at: new Date().toISOString(), purpose, recipient: this.recipient });
    entry.accesses = entry.accesses.slice(-30);
    this.save(entries);
    return entry.tip;
  }

  acknowledge(id: string) {
    const entries = this.current();
    const entry = entries.find(e => e.id === id && e.recipient === this.recipient);
    if (!entry || entry.receipt.state === 'withdrawn') return;
    if (!entry.accesses.length) return null;
    if (entry.tip) {
      delete entry.tip;
      entry.receipt.state = 'received';
      entry.receipt.received_at = new Date().toISOString();
      this.save(entries);
    }
    return entry.receipt;
  }
}
