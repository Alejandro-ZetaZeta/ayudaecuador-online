import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createAuthSessionGate, shouldApplyAuthMeResponse } from '../src/lib/authSessionGate.ts';

describe('carrera de sesión /api/v1/auth/me', () => {
  it('aplica solo la consulta inicial vigente', () => {
    const gate = createAuthSessionGate();
    const first = gate.begin();
    assert.equal(shouldApplyAuthMeResponse(gate, first), true);
    const second = gate.begin();
    assert.equal(shouldApplyAuthMeResponse(gate, first), false);
    assert.equal(shouldApplyAuthMeResponse(gate, second), true);
  });

  it('invalida respuestas en vuelo al iniciar o cerrar sesión', () => {
    const gate = createAuthSessionGate();
    const initialMe = gate.begin();
    const loginGeneration = gate.invalidate();
    assert.equal(shouldApplyAuthMeResponse(gate, initialMe), false);
    assert.equal(shouldApplyAuthMeResponse(gate, loginGeneration), true);

    const logoutGeneration = gate.invalidate();
    assert.equal(shouldApplyAuthMeResponse(gate, loginGeneration), false);
    assert.equal(shouldApplyAuthMeResponse(gate, logoutGeneration), true);
  });
});
