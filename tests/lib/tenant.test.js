import { describe, it, expect } from 'vitest';
import { getTenantId, requireTenant, requireRole } from '../../lib/tenant.js';
import { AuthenticationError, AuthorizationError } from '../../lib/errors/index.js';

const session = (user) => ({ user });

describe('getTenantId / requireTenant', () => {
  it('lit l’entreprise de la session', () => {
    expect(getTenantId(session({ id: 1, entrepriseId: 7 }))).toBe(7);
    expect(getTenantId(session({ id: 1, id_entreprise: 9 }))).toBe(9);
  });

  it('401 sans session', () => {
    expect(() => getTenantId(null)).toThrow(AuthenticationError);
    expect(() => getTenantId(session({}))).toThrow(AuthenticationError);
  });

  it('401 pour un compte sans entreprise', () => {
    expect(() => requireTenant(session({ id: 1 }))).toThrow(AuthenticationError);
  });
});

describe('requireRole', () => {
  it('laisse passer un rôle autorisé', () => {
    expect(() => requireRole(session({ roleEntreprise: 2 }), [1, 2])).not.toThrow();
    expect(() => requireRole(session({ roleEntreprise: '1' }), [1])).not.toThrow();
  });

  it('403 pour un rôle non autorisé ou absent', () => {
    expect(() => requireRole(session({ roleEntreprise: 4 }), [1, 2])).toThrow(AuthorizationError);
    expect(() => requireRole(session({}), [1])).toThrow(AuthorizationError);
    expect(() => requireRole(null, [1])).toThrow(AuthorizationError);
  });
});
