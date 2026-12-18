// Erreurs de la base transformées en réponses claires au lieu d'une erreur 500
import { describe, it, expect } from 'vitest';
import { errorResponse, estEnUsage } from '../../lib/api-response.js';

const erreurBase = (code) => Object.assign(new Error(code), { code });

describe('errorResponse', () => {
  it('doublon (clé unique) : 409', async () => {
    const res = errorResponse(erreurBase('ER_DUP_ENTRY'));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('CONFLICT');
  });

  it('suppression refusée par une clé étrangère : 409 EN_USAGE', async () => {
    for (const code of ['ER_ROW_IS_REFERENCED_2', 'ER_ROW_IS_REFERENCED']) {
      const res = errorResponse(erreurBase(code));
      expect(res.status).toBe(409);
      expect((await res.json()).error).toMatchObject({ code: 'EN_USAGE', message: expect.stringContaining('historique') });
    }
  });

  it('autre erreur de la base : 500 sans détail', async () => {
    const res = errorResponse(erreurBase('ER_BAD_FIELD_ERROR'));
    expect(res.status).toBe(500);
    expect((await res.json()).error.message).toBe('Erreur interne');
  });
});

describe('estEnUsage', () => {
  it('reconnaît seulement le refus d’une clé étrangère', () => {
    expect(estEnUsage(erreurBase('ER_ROW_IS_REFERENCED_2'))).toBe(true);
    expect(estEnUsage(erreurBase('ER_NO_REFERENCED_ROW_2'))).toBe(false);
    expect(estEnUsage(null)).toBe(false);
  });
});
