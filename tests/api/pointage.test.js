import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { requete, contexte, sessionMembre, lire } from '../helpers/api.js';
import { reinitialiser } from '../helpers/chantiers.js';
import { NotFoundError } from '../../lib/errors/index.js';

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const repos = vi.hoisted(() => ({}));
vi.mock('next-auth', () => auth);
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/repositories/chantier.repository.js', async () => {
  const { fauxChantierRepo } = await import('../helpers/chantiers.js');
  repos.chantierRepo = fauxChantierRepo();
  return { chantierRepo: repos.chantierRepo };
});
vi.mock('../../lib/repositories/ouvrier.repository.js', () => {
  repos.ouvrierRepo = { findById: vi.fn() };
  return { ouvrierRepo: repos.ouvrierRepo };
});
vi.mock('../../lib/repositories/pointage.repository.js', () => {
  repos.pointageRepo = {
    findByChantierAndDate: vi.fn(), enregistrer: vi.fn(), affectations: vi.fn(),
    etendreAffectation: vi.fn(), transaction: vi.fn(),
  };
  return { pointageRepo: repos.pointageRepo };
});

const { GET, POST } = await import('../../src/app/api/chantiers/[id]/pointage/route.js');

// Aujourd'hui : 31 octobre 2026. Ouvrier 1 (entreprise 1) affecté au chantier 5 depuis le 1er octobre ; ouvrier 2 : autre entreprise ; ouvrier 3 : entreprise 1, non affecté.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 31, 10, 0));
  auth.getServerSession.mockReset().mockResolvedValue(sessionMembre(3, 1));
  reinitialiser(repos.chantierRepo);
  repos.ouvrierRepo.findById.mockReset().mockImplementation(async (id) => {
    if (id === 1 || id === 3) return { id_ouvrier: id, id_entreprise: 1 };
    if (id === 2) return { id_ouvrier: 2, id_entreprise: 2 };
    throw new NotFoundError('Ouvrier introuvable');
  });
  repos.pointageRepo.affectations.mockReset().mockImplementation(async (o, c) => (
    o === 1 && c === 5 ? [{ id_affectation: 40, date_debut: new Date(2026, 9, 1), date_fin: null }] : []));
  repos.pointageRepo.enregistrer.mockReset().mockResolvedValue(500);
  repos.pointageRepo.etendreAffectation.mockReset();
  repos.pointageRepo.transaction.mockReset().mockImplementation(async (fn) => fn('trans'));
  repos.pointageRepo.findByChantierAndDate.mockReset().mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

const pointer = (corps, id = '5') => POST(requete('POST', { corps }), contexte({ id }));
const PRESENCE = { id_ouvrier: 1, date_pointage: '2026-10-30', heure_arrivee: '07:30', heure_depart: '16:00', statut: 'present' };

describe('POST /api/chantiers/[id]/pointage', () => {
  it('201 : présence enregistrée avec les heures calculées', async () => {
    const { statut, corps } = await lire(await pointer(PRESENCE));
    expect(statut).toBe(201);
    expect(corps.data.id_pointage).toBe(500);
    expect(repos.pointageRepo.enregistrer).toHaveBeenCalledWith(expect.objectContaining({
      id_ouvrier: 1, id_chantier: 5, date_pointage: '2026-10-30', heures_travaillees: 8.5, pointe_par: 10,
    }), 'trans');
  });

  it('sans date : pointe aujourd’hui', async () => {
    await pointer({ id_ouvrier: 1 });
    expect(repos.pointageRepo.enregistrer.mock.calls[0][0].date_pointage).toBe('2026-10-31');
  });

  it('400 pour un ouvrier qui ne fait pas partie de l’équipe du chantier', async () => {
    const { statut, corps } = await lire(await pointer({ ...PRESENCE, id_ouvrier: 3, hors_affectation: 'jour_seul' }));
    expect(statut).toBe(400);
    expect(corps.error.message).toMatch(/ne fait pas partie de l'équipe/);
    expect(repos.pointageRepo.enregistrer).not.toHaveBeenCalled();
  });

  it('jour hors affectation sans choix : 409 HORS_AFFECTATION, rien n’est enregistré', async () => {
    const { statut, corps } = await lire(await pointer({ ...PRESENCE, date_pointage: '2026-09-30' }));
    expect(statut).toBe(409);
    expect(corps.error.code).toBe('HORS_AFFECTATION');
    expect(repos.pointageRepo.transaction).not.toHaveBeenCalled();
  });

  it('jour hors affectation, « ce jour seulement » : pointé, affectation inchangée', async () => {
    expect((await lire(await pointer({ ...PRESENCE, date_pointage: '2026-09-30', hors_affectation: 'jour_seul' }))).statut).toBe(201);
    expect(repos.pointageRepo.enregistrer).toHaveBeenCalledWith(expect.objectContaining({ date_pointage: '2026-09-30' }), 'trans');
    expect(repos.pointageRepo.etendreAffectation).not.toHaveBeenCalled();
  });

  it('jour hors affectation, « étendre » : début avancé dans la même transaction que le pointage', async () => {
    const { corps } = await lire(await pointer({ ...PRESENCE, date_pointage: '2026-09-30', hors_affectation: 'etendre' }));
    expect(corps.data.affectation_etendue).toBe(true);
    expect(repos.pointageRepo.etendreAffectation).toHaveBeenCalledWith({ id_affectation: 40, date_debut: '2026-09-30' }, 'trans');
    expect(repos.pointageRepo.enregistrer.mock.calls[0][1]).toBe('trans');
  });

  it('jour couvert : le choix envoyé ne change rien ; choix inconnu refusé', async () => {
    expect((await lire(await pointer({ ...PRESENCE, hors_affectation: 'etendre' }))).statut).toBe(201);
    expect(repos.pointageRepo.etendreAffectation).not.toHaveBeenCalled();
    expect((await lire(await pointer({ ...PRESENCE, date_pointage: '2026-09-30', hors_affectation: 'toujours' }))).statut).toBe(400);
  });

  it('403 pour un ouvrier d’une autre entreprise', async () => {
    expect((await lire(await pointer({ ...PRESENCE, id_ouvrier: 2 }))).statut).toBe(403);
  });

  it('400 pour une présence à venir', async () => {
    expect((await lire(await pointer({ ...PRESENCE, date_pointage: '2026-11-01' }))).statut).toBe(400);
  });

  it('400 pour une date inexistante ou mal formée', async () => {
    for (const d of ['2026-02-30', '30/10/2026', '2026-1-5']) {
      expect((await lire(await pointer({ ...PRESENCE, date_pointage: d }))).statut, d).toBe(400);
    }
  });

  it('400 pour un statut hors ENUM', async () => {
    expect((await lire(await pointer({ ...PRESENCE, statut: 'malade' }))).statut).toBe(400);
  });

  it('400 pour un départ avant l’arrivée ou une heure invalide', async () => {
    expect((await lire(await pointer({ ...PRESENCE, heure_depart: '07:00' }))).statut).toBe(400);
    expect((await lire(await pointer({ ...PRESENCE, heure_arrivee: '25:00' }))).statut).toBe(400);
  });

  it('absent ou en congé : heures ignorées', async () => {
    await pointer({ ...PRESENCE, statut: 'absent' });
    expect(repos.pointageRepo.enregistrer).toHaveBeenCalledWith(expect.objectContaining({
      statut: 'absent', heure_arrivee: null, heure_depart: null, heures_travaillees: null,
    }), 'trans');
  });

  it('403 pour l’ouvrier (rôle 4), en saisie comme en lecture', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(4, 1));
    expect((await lire(await pointer(PRESENCE))).statut).toBe(403);
    expect((await lire(await GET(requete('GET'), contexte({ id: '5' })))).statut).toBe(403);
  });

  it('403 pour le chantier d’une autre entreprise', async () => {
    expect((await lire(await pointer(PRESENCE, '6'))).statut).toBe(403);
  });
});
