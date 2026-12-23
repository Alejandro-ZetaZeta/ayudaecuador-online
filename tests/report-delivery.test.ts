import assert from 'node:assert/strict';
import { it } from 'node:test';
import { ReportDeliveryError, sendReport } from '../src/public/submit.ts';

it('ofrece guardar el mismo envío si la red falla o falta confirmación, pero no ante datos rechazados', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'XMLHttpRequest');
  let result: number | 'timeout' | 'error' = 201;
  class Request {
    upload = {};
    status = 0;
    responseText = '';
    onload!: () => void;
    ontimeout!: () => void;
    onerror!: () => void;
    open() {}
    setRequestHeader() {}
    send() {
      if (result === 'timeout') return this.ontimeout();
      if (result === 'error') return this.onerror();
      this.status = result;
      this.responseText = result === 201 ? '{"id":"AY-12345678","photos_saved":1}'
        : result === 200 ? '<html>Sin acceso</html>' : '{"error":"No se pudo enviar"}';
      this.onload();
    }
  }
  Object.defineProperty(globalThis, 'XMLHttpRequest', { configurable: true, value: Request });
  try {
    const send = () => sendReport({}, () => {});
    assert.deepEqual(await send(), { id: 'AY-12345678', photos_saved: 1 });
    for (result of ['error', 'timeout', 200, 408, 503] as const) await assert.rejects(send(), ReportDeliveryError);
    for (result of [400, 413, 422, 429]) {
      await assert.rejects(send(), (e: unknown) => e instanceof Error && !(e instanceof ReportDeliveryError));
    }
  } finally {
    if (original) Object.defineProperty(globalThis, 'XMLHttpRequest', original);
    else Reflect.deleteProperty(globalThis, 'XMLHttpRequest');
  }
});
