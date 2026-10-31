import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NotFoundError, AuthorizationError, ValidationError } from '../../lib/errors/index.js';

const chantierRepo = vi.hoisted(() => ({ findById: vi.fn() }));
vi.mock('../../lib/repositories/chantier.repository.js', () => ({ chantierRepo }));

const { parseChantierId, verifyChantierEntreprise } = await import('../../lib/tenant.js');

beforeEach(() => {
  chantierRepo.findById.mockReset().mockImplementation(async (id) => {
    if (id === 5) return { id_chantier: 5, id_entreprise: 1 };
    if (id === 6) return { id_chantier: 6, id_entreprise: '2' };
    throw new NotFoundError('Chantier introuvable');
  });
});

describe('parseChantierId', () => {
  it('lit l’identifiant de l’URL (params en promesse)', async () => {
    expect(await parseChantierId(Promise.resolve({ id: '12' }))).toBe(12);
  });

  it('refuse zéro, négatif ou texte', async () => {
    for (const id of ['0', '-4', 'abc', undefined]) {
      await expect(parseChantierId(Promise.resolve({ id }))).rejects.toThrow(ValidationError);
    }
  });
});

describe('verifyChantierEntreprise', () => {
  it('renvoie le chantier de l’entreprise', async () => {
    expect(await verifyChantierEntreprise(5, 1)).toEqual({ id_chantier: 5, id_entreprise: 1 });
    expect(await verifyChantierEntreprise(6, '2')).toMatchObject({ id_chantier: 6 });
  });

  it('403 pour le chantier d’une autre entreprise', async () => {
    await expect(verifyChantierEntreprise(6, 1)).rejects.toThrow(AuthorizationError);
  });

  it('404 pour un chantier inexistant', async () => {
    await expect(verifyChantierEntreprise(99, 1)).rejects.toThrow(NotFoundError);
  });
});
