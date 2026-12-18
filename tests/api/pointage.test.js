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
    etendreAffectation: vi.fn(), transaction: vi.fn(), duJour: vi.fn(), archiver: vi.fn(),
    ailleursLeMemeJour: vi.fn(), findOneBy: vi.fn(), historique: vi.fn(),
  };
  return { pointageRepo: repos.pointageRepo };
});

vi.mock('../../lib/repositories/chantier-suivi.repository.js', () => {
  repos.suivi = { jourEnPause: vi.fn() };
  return { chantierSuiviRepo: repos.suivi };
});

const { GET, POST } = await import('../../src/app/api/chantiers/[id]/pointage/route.js');
const historique = await import('../../src/app/api/chantiers/[id]/pointage/historique/route.js');
const { MEMBRES } = await import('../helpers/chantiers.js');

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
  repos.pointageRepo.duJour.mockReset().mockResolvedValue([]);
  repos.pointageRepo.archiver.mockReset();
  repos.pointageRepo.ailleursLeMemeJour.mockReset().mockResolvedValue([]);
  repos.pointageRepo.historique.mockReset().mockResolvedValue([]);
  // Chantier 5 en pause du 20 au 25 octobre (reprise le 25)
  repos.suivi.jourEnPause.mockReset().mockImplementation(async (c, jour) => c === 5 && jour >= '2026-10-20' && jour < '2026-10-25');
  // Pointage 70 sur le chantier 5, 71 sur le chantier 6
  repos.pointageRepo.findOneBy.mockReset().mockImplementation(async (_w, [id, c]) => (
    (id === 70 && c === 5) || (id === 71 && c === 6) ? { id_pointage: id, id_chantier: c } : null));
});

// Pointage du même ouvrier, le même jour, sur le chantier 7 (« Entrepôt ») de la même entreprise
const AILLEURS = { id_pointage: 61, id_chantier: 7, chantier_nom: 'Entrepôt', heure_arrivee: '08:00:00', heure_depart: '15:00:00', statut: 'present' };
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

  it('chantier en pause ce jour-là : 409 CHANTIER_EN_PAUSE, rien n’est enregistré ; jour de reprise accepté', async () => {
    const { statut, corps } = await lire(await pointer({ ...PRESENCE, date_pointage: '2026-10-22' }));
    expect(statut).toBe(409);
    expect(corps.error.code).toBe('CHANTIER_EN_PAUSE');
    expect(repos.pointageRepo.enregistrer).not.toHaveBeenCalled();
    expect((await lire(await pointer({ ...PRESENCE, date_pointage: '2026-10-25' }))).statut).toBe(201);
  });

  it('chantier terminé ou annulé : 409 CHANTIER_CLOS, rien n’est enregistré', async () => {
    for (const statut of ['termine', 'annule']) {
      repos.chantierRepo.findById.mockResolvedValueOnce({ id_chantier: 5, id_entreprise: 1, numero: 5, statut });
      const { statut: code, corps } = await lire(await pointer(PRESENCE));
      expect(code, statut).toBe(409);
      expect(corps.error.code).toBe('CHANTIER_CLOS');
    }
    expect(repos.pointageRepo.enregistrer).not.toHaveBeenCalled();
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

describe('Plusieurs chantiers le même jour : pas de chevauchement', () => {
  it('409 CHEVAUCHEMENT si les heures chevauchent un autre chantier, rien n’est enregistré', async () => {
    repos.pointageRepo.duJour.mockResolvedValue([AILLEURS]);
    const { statut, corps } = await lire(await pointer({ ...PRESENCE, heure_arrivee: '14:00', heure_depart: '18:00' }));
    expect(statut).toBe(409);
    expect(corps.error.code).toBe('CHEVAUCHEMENT');
    expect(corps.error.message).toContain('08:00-15:00 sur Entrepôt');
    expect(repos.pointageRepo.enregistrer).not.toHaveBeenCalled();
  });

  it('accepté quand la plage commence à l’heure de départ de l’autre chantier', async () => {
    repos.pointageRepo.duJour.mockResolvedValue([AILLEURS]);
    expect((await lire(await pointer({ ...PRESENCE, heure_arrivee: '15:00', heure_depart: '18:00' }))).statut).toBe(201);
  });

  it('autre chantier sans heure de départ : l’ouvrier y est encore, plage refusée', async () => {
    repos.pointageRepo.duJour.mockResolvedValue([{ ...AILLEURS, heure_depart: null }]);
    expect((await lire(await pointer({ ...PRESENCE, heure_arrivee: '16:00', heure_depart: '18:00' }))).statut).toBe(409);
  });

  it('absent ailleurs, ou absent ici : pas de chevauchement', async () => {
    repos.pointageRepo.duJour.mockResolvedValue([{ ...AILLEURS, statut: 'absent', heure_arrivee: null, heure_depart: null }]);
    expect((await lire(await pointer(PRESENCE))).statut).toBe(201);
    repos.pointageRepo.duJour.mockResolvedValue([AILLEURS]);
    expect((await lire(await pointer({ ...PRESENCE, statut: 'absent' }))).statut).toBe(201);
  });

  it('chef non affecté à l’autre chantier : son nom n’est pas révélé', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(2, 1));
    repos.pointageRepo.duJour.mockResolvedValue([AILLEURS]);
    const { corps } = await lire(await pointer({ ...PRESENCE, heure_arrivee: '09:00', heure_depart: '12:00' }));
    expect(corps.error.message).toContain('sur un autre chantier');
    expect(corps.error.message).not.toContain('Entrepôt');
    MEMBRES.add('7:10');
    expect((await lire(await pointer({ ...PRESENCE, heure_arrivee: '09:00', heure_depart: '12:00' }))).corps.error.message).toContain('Entrepôt');
  });

  it('GET : renvoie les plages des autres chantiers, nom masqué pour un chef non affecté', async () => {
    repos.pointageRepo.ailleursLeMemeJour.mockResolvedValue([{ ...AILLEURS, id_ouvrier: 1 }]);
    const lireJour = async () => (await lire(await GET(requete('GET', { url: 'http://localhost/x?date=2026-10-30' }), contexte({ id: '5' })))).corps.data;
    expect((await lireJour()).ailleurs[0].chantier_nom).toBe('Entrepôt');
    expect(repos.pointageRepo.ailleursLeMemeJour).toHaveBeenCalledWith(5, '2026-10-30', 1);
    auth.getServerSession.mockResolvedValue(sessionMembre(2, 1));
    expect((await lireJour()).ailleurs[0].chantier_nom).toBe('un autre chantier');
  });
});

describe('Historique des corrections', () => {
  const EXISTANT = { id_pointage: 70, id_chantier: 5, heure_arrivee: '07:30:00', heure_depart: '16:00:00', statut: 'present', note: null, pointe_par: 12 };

  it('un pointage corrigé archive l’ancienne version, avec l’auteur de la correction', async () => {
    repos.pointageRepo.duJour.mockResolvedValue([EXISTANT]);
    await pointer({ ...PRESENCE, heure_depart: '17:00' });
    expect(repos.pointageRepo.archiver).toHaveBeenCalledWith(EXISTANT, 10, 'trans');
    expect(repos.pointageRepo.enregistrer).toHaveBeenCalled();
  });

  it('même saisie renvoyée : rien n’est archivé ; premier pointage : rien non plus', async () => {
    repos.pointageRepo.duJour.mockResolvedValue([EXISTANT]);
    await pointer(PRESENCE);
    repos.pointageRepo.duJour.mockResolvedValue([]);
    await pointer(PRESENCE);
    expect(repos.pointageRepo.archiver).not.toHaveBeenCalled();
  });

  it('GET historique : pointage du chantier seulement, identifiant vérifié, droit pointer', async () => {
    const consulter = (idPointage, id = '5') => historique.GET(
      requete('GET', { url: `http://localhost/x?id_pointage=${idPointage}` }), contexte({ id }));
    expect((await lire(await consulter('70'))).statut).toBe(200);
    expect(repos.pointageRepo.historique).toHaveBeenCalledWith(70);
    expect((await lire(await consulter('71'))).statut).toBe(404);
    expect((await lire(await consulter('70abc'))).statut).toBe(400);
    auth.getServerSession.mockResolvedValue(sessionMembre(4, 1));
    expect((await lire(await consulter('70'))).statut).toBe(403);
    auth.getServerSession.mockResolvedValue(null);
    expect((await lire(await consulter('70'))).statut).toBe(401);
  });
});
