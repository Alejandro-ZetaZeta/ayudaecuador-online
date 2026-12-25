import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { withoutMetadata } from '../server/photoMetadata.ts';
import { decodePhoto } from '../server/privateFiles.ts';
import { jsonFetch, startTestServer, TEST_ADMIN_TOKEN, testJpeg, type StartedServer } from './helpers.ts';

// Antes de cargar los almacenes: estas pruebas no deben escribir en la carpeta de datos de quien las corre
process.env.PERSISTENCE_DISABLED = '1';
const { createFactCheck, listFactChecks, reviewFactCheck } = await import('../server/editorialStore.ts');
const { createReunificationRecord, validateSafeImageDataUrl } = await import('../server/reunificationStore.ts');

const SECRET = 'GPS -0.9621,-80.7127';
const segment = (marker: number, content: string) =>
  Buffer.concat([Buffer.from([0xff, marker, 0, content.length + 2]), Buffer.from(content, 'latin1')]);
const pngChunk = (name: string, content: Buffer) => {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(content.length);
  return Buffer.concat([size, Buffer.from(name), content, Buffer.alloc(4)]);
};
const webpChunk = (name: string, content: Buffer) => {
  const size = Buffer.alloc(4);
  size.writeUInt32LE(content.length);
  return Buffer.concat([Buffer.from(name), size, content, Buffer.alloc(content.length % 2)]);
};
const webp = (...chunks: Buffer[]) => {
  const body = Buffer.concat([Buffer.from('WEBP'), ...chunks]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  return Buffer.concat([Buffer.from('RIFF'), size, body]);
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const tagged = testJpeg(400, segment(0xe0, 'JFIF\0'), segment(0xe1, `Exif\0\0${SECRET}`), segment(0xe2, 'ICC_PROFILE\0color'), segment(0xe2, `MPF\0${SECRET}`), segment(0xfe, SECRET));

describe('datos ocultos de las fotos', () => {
  it('JPEG: se va la ubicación, también la que sigue al final, y quedan imagen y color', () => {
    const clean = withoutMetadata(Buffer.concat([tagged, tagged]), 'image/jpeg')!;
    assert.equal(clean.includes(SECRET), false);
    assert.ok(clean.includes('JFIF') && clean.includes('ICC_PROFILE'));
    assert.deepEqual(withoutMetadata(clean, 'image/jpeg'), clean);
    const plain = testJpeg(5000);
    assert.deepEqual(withoutMetadata(plain, 'image/jpeg'), plain, 'una foto limpia no cambia');
  });

  it('JPEG: también se revisa lo que va entre dos barridos', () => {
    const scan = Buffer.from([0xff, 0xda, 0, 2, 7, 0xff, 0, 7, 0xff, 0xd0, 7]);
    const image = (...middle: Buffer[]) => Buffer.concat([Buffer.from([0xff, 0xd8]), scan, ...middle, scan, Buffer.from([0xff, 0xd9])]);
    assert.deepEqual(withoutMetadata(image(segment(0xe1, SECRET)), 'image/jpeg'), image());
  });

  it('PNG y WebP: se van los textos y el EXIF', () => {
    assert.deepEqual(withoutMetadata(PNG, 'image/png'), PNG);
    const dirty = Buffer.concat([PNG.subarray(0, 33), pngChunk('eXIf', Buffer.from(SECRET)), pngChunk('tEXt', Buffer.from(SECRET)), PNG.subarray(33), Buffer.from(SECRET)]);
    assert.deepEqual(withoutMetadata(dirty, 'image/png'), PNG);

    const pixels = webpChunk('VP8 ', Buffer.from('imagen'));
    const header = (flags: number) => webpChunk('VP8X', Buffer.from([flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    const photo = webp(header(0b101100), pixels, webpChunk('EXIF', Buffer.from(SECRET)), webpChunk('XMP ', Buffer.from(SECRET)));
    assert.deepEqual(withoutMetadata(photo, 'image/webp'), webp(header(0b100000), pixels));
  });

  it('un archivo mal formado se rechaza', () => {
    const cut = [tagged.subarray(0, 30), tagged.subarray(0, -2), Buffer.from([0xff, 0xd8, 0xff]), Buffer.from([0xff, 0xd8, 0xff, 0xd9]), Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 0])];
    for (const body of cut) assert.equal(withoutMetadata(body, 'image/jpeg'), null);
    assert.equal(withoutMetadata(PNG.subarray(0, -5), 'image/png'), null);
    assert.equal(withoutMetadata(webp(pngChunk('raro', Buffer.alloc(9))), 'image/webp'), null);
  });

  it('las dos entradas de fotos devuelven la copia limpia', () => {
    const url = `data:image/jpeg;base64,${tagged.toString('base64')}`;
    const report = decodePhoto(url);
    assert.ok('body' in report && !report.body.includes(SECRET));
    assert.equal(Buffer.from(validateSafeImageDataUrl(url).base64!, 'base64').includes(SECRET), false);
  });
});

const photoOf = (chars: number) => `data:image/jpeg;base64,${'A'.repeat(chars)}`;

describe('topes de lo que espera revisión', () => {
  const check = (n: number, extra: Partial<Parameters<typeof createFactCheck>[0]> = {}) => createFactCheck({
    headline: `Noticia ${n}`, claim_summary: 'Resumen de prueba', media_kind: 'texto', platform: 'web', source_url: '',
    file_name: null, file_mime: null, file_size_bytes: null, content_sha256: `h${n}`, image_preview_data_url: null, province: 'Manabí',
    emergency_id: null, verdict: 'en_revision', explanation: '', reference_sources: [], ai_analysis: null, submitted_by_name: 'Prueba',
    can_publish_directly: false, actor_role: 'public', ...extra,
  });
  const person = (ip: string, photo: string | null = null) => createReunificationRecord({
    subject_kind: 'pet', direction: 'missing', is_minor: false, full_name: 'Mascota de prueba', approximate_age: '', species_or_profile: 'Perro',
    physical_description: 'Pelaje café', distinctive_marks: '', clothing_or_collar: '', province: 'Manabí', canton: 'Manta', last_seen_zone: 'Centro',
    last_seen_at: '', reporter_name: 'Prueba', reporter_contact: '0990000000', reporter_ip_hmac: ip, photo_data_url: photo,
    photo_mime_type: null, photo_base64: null, photo_public_mode: 'blurred_pending', guardian_authorization: false,
  });

  it('noticias: llena la bandeja, el público espera, la redacción sigue y revisar libera lugar', () => {
    assert.equal(typeof check(0, { image_preview_data_url: photoOf(39_000_000) }), 'object');
    assert.equal(check(1, { image_preview_data_url: photoOf(2_000_000) }), 'images_full');
    let n = 2;
    while (typeof check(n) === 'object') assert.ok(n++ < 1000, 'nunca se llenó');
    assert.equal(check(n), 'full');
    assert.equal(typeof check(n, { can_publish_directly: true, actor_role: 'official_media' }), 'object');
    const waiting = listFactChecks({}).filter((f) => f.verdict === 'en_revision');
    for (const f of waiting.slice(0, 2)) reviewFactCheck(f.id, { verdict: 'falso_manipulado', explanation: 'Revisado en la prueba', actor_role: 'official_media' });
    assert.equal(typeof check(n), 'object');
  });

  it('reunificación: una conexión no ocupa toda la bandeja y sin foto siempre hay lugar para otra', () => {
    assert.equal(typeof person('a', photoOf(39_000_000)), 'object');
    assert.equal(person('b', photoOf(2_000_000)), 'photos_full');
    let sent = 1;
    while (typeof person('a') === 'object') assert.ok(sent++ < 1000, 'nunca se llenó');
    assert.equal(sent, 200);
    assert.equal(typeof person('b'), 'object');
  });
});

describe('servicios que usan claves del servidor', () => {
  let server: StartedServer;
  before(async () => { server = await startTestServer({ PERSISTENCE_DISABLED: '0', PERSISTENCE_DIR: '/dev/null/no-se-puede' }); });
  after(async () => { await server.stop(); });
  const post = (path: string, body: unknown, token?: string) => jsonFetch(`${server.baseUrl}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body),
  });

  it('piden sesión del equipo', async () => {
    for (const [path, body] of [['/api/integrations/paquidermus/search', { query: 'agua' }], ['/api/v1/ucan/mesh-sync', {}]] as const) {
      assert.equal((await post(path, body)).res.status, 401, path);
      assert.notEqual((await post(path, body, TEST_ADMIN_TOKEN)).res.status, 401, path);
    }
  });

  it('si el disco falla, no se dice que se guardó', async () => {
    const news = await post('/api/v1/factcheck', { headline: 'Noticia de prueba', claim_summary: 'Resumen de la prueba', media_kind: 'texto' });
    assert.equal(news.res.status, 503);
    const pet = await post('/api/v2/reunification/cases', {
      subject_kind: 'pet', direction: 'missing', full_name: 'Mascota de prueba', physical_description: 'Pelaje café y corto', province: 'Manabí',
      canton: 'Manta', last_seen_zone: 'Centro', reporter_name: 'Prueba', reporter_contact: '0990000000', lopdp_consent_accepted: true,
    });
    assert.equal(pet.res.status, 503);
  });
});
