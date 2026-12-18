import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requete, contexte, sessionMembre, lire } from '../helpers/api.js';
import { reinitialiser } from '../helpers/chantiers.js';

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const repos = vi.hoisted(() => ({ parTable: {} }));
vi.mock('next-auth', () => auth);
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/plan-guard.js', () => ({ checkFeature: vi.fn(async () => {}) }));
vi.mock('../../lib/repositories/chantier.repository.js', async () => {
  const { fauxChantierRepo } = await import('../helpers/chantiers.js');
  repos.chantierRepo = { ...fauxChantierRepo(), update: vi.fn(), delete: vi.fn(), findWithStats: vi.fn() };
  return { chantierRepo: repos.chantierRepo };
});
// Les routes Lots et Photos créent leur dépôt avec new BaseRepository('Table', …)
vi.mock('../../lib/repositories/base.repository.js', () => ({
  BaseRepository: class {
    constructor(table) {
      repos.parTable[table] ??= { raw: vi.fn(), create: vi.fn(), findOneBy: vi.fn() };
      return repos.parTable[table];
    }
  },
}));
vi.mock('../../lib/repositories/chantier-suivi.repository.js', () => {
  repos.suivi = {
    pauseEnCours: vi.fn(), nbModifications: vi.fn(), premiereActivite: vi.fn(), enregistrerModification: vi.fn(),
    changerStatut: vi.fn(), aPrevenir: vi.fn(), historique: vi.fn(), pauses: vi.fn(),
  };
  return { chantierSuiviRepo: repos.suivi };
});
const journalSecurite = vi.hoisted(() => ({ journaliser: vi.fn() }));
vi.mock('../../lib/journal-securite.js', () => journalSecurite);
const notifications = vi.hoisted(() => ({ createNotification: vi.fn() }));
vi.mock('../../lib/notifications.js', () => notifications);
vi.mock('../../lib/repositories/journal.repository.js', () => {
  repos.journalRepo = { findByChantier: vi.fn(), create: vi.fn(), findOneBy: vi.fn(), update: vi.fn() };
  return { journalRepo: repos.journalRepo };
});
vi.mock('../../lib/repositories/budget.repository.js', () => {
  repos.budgetRepo = { getSynthese: vi.fn(), findByChantier: vi.fn(), create: vi.fn(), update: vi.fn() };
  return { budgetRepo: repos.budgetRepo };
});
vi.mock('../../lib/repositories/tache.repository.js', () => {
  repos.tacheRepo = { raw: vi.fn(), findByChantier: vi.fn(), findOneBy: vi.fn(), update: vi.fn() };
  return { tacheRepo: repos.tacheRepo };
});
vi.mock('../../lib/algorithms/cpm.js', () => ({ calculateCPM: vi.fn(() => []) }));
vi.mock('../../lib/import-taches-service.js', () => ({
  generateImportTemplate: vi.fn(), parseImportFile: vi.fn(async () => [{ nom: 'Fouilles' }]),
  importTaches: vi.fn(async () => ({ total: 1, created: 1, skipped: 0, errors: [] })),
}));

const chantier = await import('../../src/app/api/chantiers/[id]/route.js');
const statut = await import('../../src/app/api/chantiers/[id]/statut/route.js');
const historique = await import('../../src/app/api/chantiers/[id]/historique/route.js');
const lots = await import('../../src/app/api/chantiers/[id]/lots/route.js');
const journal = await import('../../src/app/api/chantiers/[id]/journal/route.js');
const entreeJournal = await import('../../src/app/api/chantiers/[id]/journal/[journalId]/route.js');
const budget = await import('../../src/app/api/chantiers/[id]/budget/route.js');
const planning = await import('../../src/app/api/chantiers/[id]/planning/route.js');
const importTaches = await import('../../src/app/api/chantiers/[id]/taches/import/route.js');
const chat = await import('../../src/app/api/chantiers/[id]/chat/route.js');
const service = await import('../../lib/import-taches-service.js');
const planGuard = await import('../../lib/plan-guard.js');
const { PlanLimitError } = await import('../../lib/errors/index.js');

beforeEach(() => {
  auth.getServerSession.mockReset();
  reinitialiser(repos.chantierRepo);
  repos.chantierRepo.update.mockReset();
  repos.chantierRepo.delete.mockReset();
  repos.suivi.premiereActivite.mockReset().mockResolvedValue(null);
  repos.suivi.enregistrerModification.mockReset();
  repos.suivi.changerStatut.mockReset().mockImplementation(async (_id, action) => ({ statut: action === 'pause' ? 'en_pause' : 'en_cours', changements: [] }));
  repos.suivi.aPrevenir.mockReset().mockResolvedValue([20, 21]);
  repos.suivi.historique.mockReset().mockResolvedValue([]);
  repos.suivi.pauses.mockReset().mockResolvedValue([]);
  journalSecurite.journaliser.mockReset();
  notifications.createNotification.mockReset();
  repos.journalRepo.create.mockReset().mockResolvedValue({ id_journal: 1 });
  repos.journalRepo.update.mockReset();
  // Entrées existantes : 3 sur le chantier 5 le 2026-12-08, 4 sur le chantier 6
  repos.journalRepo.findOneBy.mockReset().mockImplementation(async (where, params) => {
    const ENTREES = [{ id_journal: 3, id_chantier: 5, date_journal: '2026-12-08' }, { id_journal: 4, id_chantier: 6, date_journal: '2026-12-08' }];
    if (where.startsWith('id_journal')) return ENTREES.find((e) => e.id_journal === params[0] && e.id_chantier === params[1]) || null;
    return ENTREES.find((e) => e.id_chantier === params[0] && e.date_journal === params[1]) || null;
  });
  repos.budgetRepo.findByChantier.mockReset().mockResolvedValue(null);
  repos.budgetRepo.create.mockReset().mockResolvedValue({ id_budget: 1 });
  repos.budgetRepo.getSynthese.mockReset().mockResolvedValue({});
  for (const r of Object.values(repos.parTable)) { r.create.mockReset().mockResolvedValue({ id_lot: 1 }); r.raw.mockReset().mockResolvedValue([]); }
  // Tâches 40 et 41 sur le chantier 5 ; 50 sur le chantier 6
  repos.tacheRepo.raw.mockReset().mockImplementation(async (sql, params) => {
    if (sql.includes('COUNT(*)')) {
      const [c, a, b] = params;
      const sur5 = [40, 41];
      return [{ n: c === 5 ? [a, b].filter((t) => sur5.includes(t)).length : 0 }];
    }
    return [];
  });
  repos.tacheRepo.findOneBy.mockReset().mockImplementation(async (_w, [id, c]) => ([40, 41].includes(id) && c === 5 ? { id_tache: id, id_chantier: 5 } : null));
  repos.tacheRepo.findByChantier.mockReset().mockResolvedValue([]);
  repos.tacheRepo.update.mockReset();
  service.importTaches.mockClear();
});

const connecte = (role) => auth.getServerSession.mockResolvedValue(sessionMembre(role, 1));
const ctx = (id = '5') => contexte({ id });

describe('Chantier (/api/chantiers/[id])', () => {
  const modifier = (corps, id) => chantier.PUT(requete('PUT', { corps }), ctx(id));
  const supprimer = (id) => chantier.DELETE(requete('DELETE'), ctx(id));

  it('suppression réservée à l’admin : 403 pour le chef de chantier', async () => {
    connecte(2);
    expect((await lire(await supprimer())).statut).toBe(403);
    expect(repos.chantierRepo.delete).not.toHaveBeenCalled();
  });

  it('suppression : 200 pour l’admin, 403 pour le chantier d’une autre entreprise', async () => {
    connecte(1);
    expect((await lire(await supprimer('6'))).statut).toBe(403);
    expect((await lire(await supprimer())).statut).toBe(200);
    expect(repos.chantierRepo.delete).toHaveBeenCalledWith(5);
  });

  it('suppression : 409 pour un chantier qui a un historique (refus de la base)', async () => {
    connecte(1);
    repos.chantierRepo.delete.mockRejectedValueOnce(Object.assign(new Error('fk'), { code: 'ER_ROW_IS_REFERENCED_2' }));
    const res = await lire(await supprimer());
    expect(res.statut).toBe(409);
    expect(res.corps.error).toMatchObject({ code: 'CHANTIER_HISTORIQUE', message: expect.stringContaining('Terminé ou Annulé') });
  });

  it('modification : 403 pour le conducteur, 200 pour le chef', async () => {
    connecte(3);
    expect((await lire(await modifier({ nom: 'Villa R+3' }))).statut).toBe(403);
    connecte(2);
    expect((await lire(await modifier({ nom: 'Villa R+3' }))).statut).toBe(200);
  });

  it('modification : statut, avancement, budget et fin réelle refusés (400), rien n’est écrit', async () => {
    connecte(1);
    for (const corps of [{ statut: 'termine' }, { statut: '' }, { progression: 100 }, { budget_prevu: 1 }, { date_fin_reelle: '2026-12-01' }]) {
      expect((await lire(await modifier({ nom: 'Villa', ...corps }))).statut, JSON.stringify(corps)).toBe(400);
    }
    expect(repos.suivi.enregistrerModification).not.toHaveBeenCalled();
    expect(repos.chantierRepo.update).not.toHaveBeenCalled();
  });

  it('modification : champs hors liste ignorés, changement gardé dans l’historique avec son auteur', async () => {
    connecte(1);
    expect((await lire(await modifier({ nom: 'Villa R+3', id_entreprise: 2 }))).statut).toBe(200);
    expect(repos.suivi.enregistrerModification).toHaveBeenCalledWith(
      5, { nom: 'Villa R+3' }, [{ champ: 'nom', avant: 'Villa R+2', apres: 'Villa R+3' }], 10,
    );
  });

  it('modification : rien de changé, rien d’écrit', async () => {
    connecte(1);
    expect((await lire(await modifier({ nom: 'Villa R+2' }))).corps.data.modifications).toBe(0);
    expect(repos.suivi.enregistrerModification).not.toHaveBeenCalled();
  });

  it('modification : 409 pour un chantier terminé ou annulé', async () => {
    connecte(1);
    repos.chantierRepo.findById.mockResolvedValueOnce({ id_chantier: 5, id_entreprise: 1, nom: 'Villa R+2', statut: 'termine' });
    const res = await lire(await modifier({ nom: 'Villa R+3' }));
    expect(res.statut).toBe(409);
    expect(res.corps.error.code).toBe('CHANTIER_CLOS');
  });

  it('modification : début après la première activité refusé, fin avant début refusée', async () => {
    connecte(1);
    repos.suivi.premiereActivite.mockResolvedValue('2026-03-12');
    const res = await lire(await modifier({ date_debut: '2026-04-01' }));
    expect(res.statut).toBe(400);
    expect(res.corps.error.message).toContain('12/03/2026');
    expect((await lire(await modifier({ date_debut: '2026-03-01', date_fin_prevue: '2026-02-01' }))).statut).toBe(400);
    expect((await lire(await modifier({ date_debut: '2026-03-01' }))).statut).toBe(200);
  });
});

describe('Statut du chantier (/api/chantiers/[id]/statut)', () => {
  const action = (corps, id) => statut.POST(requete('POST', { corps }), ctx(id));

  it('401 sans session, 403 pour le conducteur, 403 sur le chantier d’une autre entreprise', async () => {
    auth.getServerSession.mockResolvedValue(null);
    expect((await lire(await action({ action: 'demarrer' }))).statut).toBe(401);
    connecte(3);
    expect((await lire(await action({ action: 'demarrer' }))).statut).toBe(403);
    connecte(1);
    expect((await lire(await action({ action: 'demarrer' }, '6'))).statut).toBe(403);
    expect(repos.suivi.changerStatut).not.toHaveBeenCalled();
  });

  it('le chef met en pause ; annuler et rouvrir sont réservés à l’admin', async () => {
    connecte(2);
    expect((await lire(await action({ action: 'annuler' }))).statut).toBe(403);
    expect((await lire(await action({ action: 'rouvrir' }))).statut).toBe(403);
    expect((await lire(await action({ action: 'pause', motif: 'intemperies' }))).statut).toBe(200);
    connecte(1);
    expect((await lire(await action({ action: 'annuler' }))).statut).toBe(200);
    expect(journalSecurite.journaliser).toHaveBeenCalledWith('chantier_annule', expect.anything());
  });

  it('400 pour une action inconnue ou une pause sans motif valable', async () => {
    connecte(1);
    expect((await lire(await action({ action: 'archiver' }))).statut).toBe(400);
    expect((await lire(await action({ action: 'pause' }))).statut).toBe(400);
    expect((await lire(await action({ action: 'pause', motif: 'autre' }))).statut).toBe(400);
    expect(repos.suivi.changerStatut).not.toHaveBeenCalled();
  });

  it('pause : motif transmis, équipe et admins prévenus', async () => {
    connecte(1);
    await action({ action: 'pause', motif: 'paiement_client', detail: ' acompte 2 ' });
    expect(repos.suivi.changerStatut).toHaveBeenCalledWith(
      5, 'pause', { pause: { motif: 'paiement_client', detail: 'acompte 2', reprise_prevue: null }, decalerFin: false }, 10,
    );
    expect(notifications.createNotification).toHaveBeenCalledTimes(2);
    expect(notifications.createNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: 20, lien: '/chantiers/5' }));
  });

  it('statut changé entre-temps : 409 relayé', async () => {
    connecte(1);
    const { ConflictError } = await import('../../lib/errors/index.js');
    repos.suivi.changerStatut.mockRejectedValueOnce(new ConflictError('Le statut du chantier a changé', 'STATUT_INCOMPATIBLE'));
    expect((await lire(await action({ action: 'terminer' }))).statut).toBe(409);
  });
});

describe('Historique du chantier (/api/chantiers/[id]/historique)', () => {
  it('401 sans session, 403 pour une autre entreprise, 200 pour un membre', async () => {
    auth.getServerSession.mockResolvedValue(null);
    expect((await lire(await historique.GET(requete('GET'), ctx()))).statut).toBe(401);
    connecte(3);
    expect((await lire(await historique.GET(requete('GET'), ctx('6')))).statut).toBe(403);
    expect((await lire(await historique.GET(requete('GET'), ctx()))).statut).toBe(200);
  });
});

describe('Lots et journal', () => {
  it('création d’un lot : 403 pour le conducteur, lot rattaché au chantier de l’URL pour le chef', async () => {
    connecte(3);
    expect((await lire(await lots.POST(requete('POST', { corps: { nom: 'Gros œuvre' } }), ctx()))).statut).toBe(403);
    connecte(2);
    expect((await lire(await lots.POST(requete('POST', { corps: { nom: 'Gros œuvre', id_chantier: 6 } }), ctx()))).statut).toBe(201);
    expect(repos.parTable.Lot.create).toHaveBeenCalledWith(expect.objectContaining({ id_chantier: 5 }));
  });

  it('journal : le conducteur ajoute une entrée sur le chantier de l’URL', async () => {
    connecte(3);
    const corps = { date_journal: '2026-12-09', meteo: 'ensoleille', resume: 'Coulage dalle', id_chantier: 6 };
    expect((await lire(await journal.POST(requete('POST', { corps }), ctx()))).statut).toBe(201);
    expect(repos.journalRepo.create).toHaveBeenCalledWith(expect.objectContaining({ id_chantier: 5, date_journal: '2026-12-09' }));
  });

  it('journal : un jour déjà rempli est refusé (409 JOURNAL_EXISTANT), rien n’est créé', async () => {
    connecte(3);
    const { statut, corps } = await lire(await journal.POST(requete('POST', { corps: { date_journal: '2026-12-08' } }), ctx()));
    expect(statut).toBe(409);
    expect(corps.error.code).toBe('JOURNAL_EXISTANT');
    expect(repos.journalRepo.create).not.toHaveBeenCalled();
  });

  it('journal : date à venir refusée (400)', async () => {
    connecte(3);
    expect((await lire(await journal.POST(requete('POST', { corps: { date_journal: '2999-01-01' } }), ctx()))).statut).toBe(400);
    expect(repos.journalRepo.create).not.toHaveBeenCalled();
  });

  it('journal : 403 pour l’ouvrier, 403 sur le chantier d’une autre entreprise', async () => {
    connecte(4);
    expect((await lire(await journal.POST(requete('POST', { corps: { resume: 'RAS' } }), ctx()))).statut).toBe(403);
    connecte(1);
    expect((await lire(await journal.POST(requete('POST', { corps: { resume: 'RAS' } }), ctx('6')))).statut).toBe(403);
    expect(repos.journalRepo.create).not.toHaveBeenCalled();
  });
});

describe('Compléter une entrée du journal (PUT …/journal/[journalId])', () => {
  const completer = (journalId, corps, id = '5') => entreeJournal.PUT(requete('PUT', { corps }), contexte({ id, journalId }));

  it('401 sans session', async () => {
    auth.getServerSession.mockResolvedValue(null);
    expect((await lire(await completer('3', { meteo: 'pluie' }))).statut).toBe(401);
  });

  it('le conducteur complète l’entrée du chantier', async () => {
    connecte(3);
    const corps = { date_journal: '2026-12-08', meteo: 'pluie', travaux_realises: 'Ferraillage', id_chantier: 6 };
    expect((await lire(await completer('3', corps))).statut).toBe(200);
    expect(repos.journalRepo.update).toHaveBeenCalledWith(3, expect.objectContaining({ meteo: 'pluie', travaux_realises: 'Ferraillage' }));
    expect(repos.journalRepo.update.mock.calls[0][1]).not.toHaveProperty('id_chantier');
  });

  it('404 pour l’entrée d’un autre chantier, 400 pour un identifiant invalide', async () => {
    connecte(1);
    expect((await lire(await completer('4', { meteo: 'pluie' }))).statut).toBe(404);
    expect((await lire(await completer('3abc', { meteo: 'pluie' }))).statut).toBe(400);
    expect(repos.journalRepo.update).not.toHaveBeenCalled();
  });

  it('403 pour l’ouvrier et sur le chantier d’une autre entreprise', async () => {
    connecte(4);
    expect((await lire(await completer('3', { meteo: 'pluie' }))).statut).toBe(403);
    connecte(1);
    expect((await lire(await completer('4', { meteo: 'pluie' }, '6'))).statut).toBe(403);
    expect(repos.journalRepo.update).not.toHaveBeenCalled();
  });

  it('date à venir ou météo inconnue refusées (400)', async () => {
    connecte(2);
    expect((await lire(await completer('3', { date_journal: '2999-01-01' }))).statut).toBe(400);
    expect((await lire(await completer('3', { meteo: 'neige' }))).statut).toBe(400);
    expect(repos.journalRepo.update).not.toHaveBeenCalled();
  });
});

describe('Budget', () => {
  it('lecture : 403 pour l’ouvrier, 200 pour le conducteur', async () => {
    connecte(4);
    expect((await lire(await budget.GET(requete('GET'), ctx()))).statut).toBe(403);
    connecte(3);
    expect((await lire(await budget.GET(requete('GET'), ctx()))).statut).toBe(200);
  });

  it('budget prévisionnel réservé à l’admin', async () => {
    connecte(2);
    expect((await lire(await budget.POST(requete('POST', { corps: { budget_total: 45000000 } }), ctx()))).statut).toBe(403);
    connecte(1);
    expect((await lire(await budget.POST(requete('POST', { corps: { budget_total: 45000000 } }), ctx()))).statut).toBe(201);
  });
});

describe('Planning', () => {
  const lier = (corps) => planning.POST(requete('POST', { corps }), ctx());

  it('dépendance : 404 si une des tâches est sur un autre chantier, rien n’est inséré', async () => {
    connecte(1);
    expect((await lire(await lier({ id_predecesseur: 40, id_successeur: 50 }))).statut).toBe(404);
    expect(repos.tacheRepo.raw.mock.calls.some(([sql]) => sql.startsWith('INSERT'))).toBe(false);
  });

  it('dépendance : 201 entre deux tâches du chantier, 400 sur elle-même ou type inconnu', async () => {
    connecte(2);
    expect((await lire(await lier({ id_predecesseur: 40, id_successeur: 41 }))).statut).toBe(201);
    expect((await lire(await lier({ id_predecesseur: 40, id_successeur: 40 }))).statut).toBe(400);
    expect((await lire(await lier({ id_predecesseur: 40, id_successeur: 41, type_lien: 'XX' }))).statut).toBe(400);
  });

  it('dépendance : 403 pour le conducteur', async () => {
    connecte(3);
    expect((await lire(await lier({ id_predecesseur: 40, id_successeur: 41 }))).statut).toBe(403);
  });

  it('déplacement : tâche ou tâche parente d’un autre chantier refusée', async () => {
    connecte(1);
    const deplacer = (corps) => planning.PUT(requete('PUT', { corps }), ctx());
    expect((await lire(await deplacer({ id_tache: 50, date_debut: '2026-11-02' }))).statut).toBe(404);
    expect((await lire(await deplacer({ id_tache: 40, parent_id: 50 }))).statut).toBe(400);
    expect(repos.tacheRepo.update).not.toHaveBeenCalled();
  });
});

describe('Discussion du chantier', () => {
  const lireChat = (id) => chat.GET(requete('GET', { url: 'http://localhost/api/chantiers/x/chat?limit=100' }), ctx(id));

  it('200 avec le nom du chantier, conversation créée au premier accès', async () => {
    connecte(3);
    const base = repos.chantierRepo.raw.getMockImplementation();
    repos.chantierRepo.raw.mockImplementation(async (sql, params) => {
      if (sql.startsWith('INSERT INTO Conversation')) return { insertId: 7 };
      if (sql.includes('COUNT(*)')) return [{ total: 0 }];
      return base(sql, params);
    });
    const { statut, corps } = await lire(await lireChat());
    expect(statut).toBe(200);
    expect(corps.data).toMatchObject({ conversation_id: 7, chantier_nom: 'Villa R+2', messages: [] });
    expect(repos.chantierRepo.raw).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO Conversation'), [5, 'Discussion - Villa R+2']);
  });

  it('403 sur le chantier d’une autre entreprise', async () => {
    connecte(1);
    expect((await lire(await lireChat('6'))).statut).toBe(403);
  });

  it('ouvrier : 403 en lecture et en envoi sur un chantier qui ne lui est pas affecté', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(4, 1, 11));
    expect((await lire(await lireChat())).statut).toBe(403);
    const envoi = await chat.POST(requete('POST', { corps: { contenu: 'Bonjour' } }), ctx());
    expect((await lire(envoi)).statut).toBe(403);
    expect(repos.chantierRepo.raw.mock.calls.some(([sql]) => sql.includes('ChatMessage'))).toBe(false);
  });

  it('envoi refusé (403) sans la fonctionnalité du plan, aucun message enregistré', async () => {
    connecte(1);
    planGuard.checkFeature.mockRejectedValueOnce(new PlanLimitError('Cette fonctionnalité nécessite le plan Pro.'));
    const envoi = await chat.POST(requete('POST', { corps: { contenu: 'Bonjour' } }), ctx());
    expect((await lire(envoi)).statut).toBe(403);
    expect(planGuard.checkFeature).toHaveBeenLastCalledWith(1, 'chat');
    expect(repos.chantierRepo.raw.mock.calls.some(([sql]) => sql.includes('ChatMessage'))).toBe(false);
  });
});

describe('Import de tâches', () => {
  const fichier = (nom) => {
    const fd = new FormData();
    fd.append('file', new File(['nom\nFouilles'], nom));
    return new Request('http://localhost/x', { method: 'POST', body: fd });
  };

  it('403 pour le conducteur, 403 sur le chantier d’une autre entreprise', async () => {
    connecte(3);
    expect((await lire(await importTaches.POST(fichier('t.csv'), ctx()))).statut).toBe(403);
    connecte(1);
    expect((await lire(await importTaches.POST(fichier('t.csv'), ctx('6')))).statut).toBe(403);
    expect(service.importTaches).not.toHaveBeenCalled();
  });

  it('200 pour le chef de chantier, importé sur le chantier de l’URL ; 400 pour un autre format', async () => {
    connecte(2);
    expect((await lire(await importTaches.POST(fichier('t.csv'), ctx()))).statut).toBe(200);
    expect(service.importTaches).toHaveBeenCalledWith(5, expect.any(Array));
    expect((await lire(await importTaches.POST(fichier('t.exe'), ctx()))).statut).toBe(400);
  });
});
