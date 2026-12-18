import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NotFoundError, AuthorizationError, ValidationError } from '../../lib/errors/index.js';

const chantierRepo = vi.hoisted(() => ({ findById: vi.fn(), idParNumero: vi.fn() }));
vi.mock('../../lib/repositories/chantier.repository.js', () => ({ chantierRepo }));

const { parseChantierId, verifyChantierEntreprise } = await import('../../lib/tenant.js');

beforeEach(() => {
  chantierRepo.findById.mockReset().mockImplementation(async (id) => {
    if (id === 5) return { id_chantier: 5, id_entreprise: 1 };
    if (id === 6) return { id_chantier: 6, id_entreprise: '2' };
    throw new NotFoundError('Chantier introuvable');
  });
  // Entreprise 1 : CH-001 = chantier interne 5 ; entreprise 2 : CH-001 = chantier interne 6
  chantierRepo.idParNumero.mockReset().mockImplementation(async (entreprise, numero) => (
    numero === 1 ? { 1: 5, 2: 6 }[entreprise] ?? null : null));
});

describe('parseChantierId', () => {
  const session = (entrepriseId) => ({ user: { id: 10, entrepriseId, roleEntreprise: 1 } });

  it('le numéro de l’URL désigne le chantier de l’entreprise de la session', async () => {
    expect(await parseChantierId(Promise.resolve({ id: '1' }), session(1))).toBe(5);
    expect(await parseChantierId(Promise.resolve({ id: '1' }), session(2))).toBe(6);
    expect(chantierRepo.idParNumero).toHaveBeenCalledWith(1, 1);
  });

  it('404 pour un numéro que l’entreprise n’a pas', async () => {
    await expect(parseChantierId(Promise.resolve({ id: '2' }), session(1))).rejects.toThrow(NotFoundError);
  });

  it('refuse zéro, négatif, texte ou « 12abc », sans chercher en base', async () => {
    for (const id of ['0', '-4', 'abc', '12abc', '1.5', undefined]) {
      await expect(parseChantierId(Promise.resolve({ id }), session(1))).rejects.toThrow(ValidationError);
    }
    expect(chantierRepo.idParNumero).not.toHaveBeenCalled();
  });

  it('compte sans entreprise (administration de la plateforme) : refusé', async () => {
    await expect(parseChantierId(Promise.resolve({ id: '1' }), { user: { id: 1, entrepriseId: null } })).rejects.toThrow();
    expect(chantierRepo.idParNumero).not.toHaveBeenCalled();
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
