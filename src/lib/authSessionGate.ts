export interface AuthSessionGate {
  begin: () => number;
  invalidate: () => number;
  isCurrent: (generation: number) => boolean;
  current: () => number;
}

/**
 * Serializes curator session reads. The first `/api/v1/auth/me` starts generation 1.
 * Login or logout bumps the generation so in-flight responses cannot overwrite the active session.
 */
export function createAuthSessionGate(): AuthSessionGate {
  let generation = 0;
  return {
    begin() {
      generation += 1;
      return generation;
    },
    invalidate() {
      generation += 1;
      return generation;
    },
    isCurrent(value: number) {
      return value === generation;
    },
    current() {
      return generation;
    },
  };
}

export function shouldApplyAuthMeResponse(gate: AuthSessionGate, generation: number): boolean {
  return gate.isCurrent(generation);
}
