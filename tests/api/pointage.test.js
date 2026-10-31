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
  repos.pointageRepo = { findByChantierAndDate: vi.fn(), enregistrer: vi.fn(), estAffecte: vi.fn() };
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
  repos.pointageRepo.estAffecte.mockReset().mockImplementation(async (o, c, jour) => o === 1 && c === 5 && jour >= '2026-10-01');
  repos.pointageRepo.enregistrer.mockReset().mockResolvedValue(500);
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
    }));
  });

  it('sans date : pointe aujourd’hui', async () => {
    await pointer({ id_ouvrier: 1 });
    expect(repos.pointageRepo.enregistrer.mock.calls[0][0].date_pointage).toBe('2026-10-31');
  });

  it('400 pour un ouvrier non affecté au chantier à cette date', async () => {
    const { statut, corps } = await lire(await pointer({ ...PRESENCE, id_ouvrier: 3 }));
    expect(statut).toBe(400);
    expect(corps.error.message).toBe("Cet ouvrier n'est pas affecté à ce chantier à cette date");
    expect((await lire(await pointer({ ...PRESENCE, date_pointage: '2026-09-30' }))).statut).toBe(400);
    expect(repos.pointageRepo.enregistrer).not.toHaveBeenCalled();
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
    }));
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
