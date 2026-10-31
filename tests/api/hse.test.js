import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requete, contexte, sessionMembre, lire } from '../helpers/api.js';
import { reinitialiser } from '../helpers/chantiers.js';
import { fausseConnexion } from '../helpers/fausse-connexion.js';
import { NotFoundError } from '../../lib/errors/index.js';

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const repos = vi.hoisted(() => ({}));
const db = vi.hoisted(() => ({ connectDB: vi.fn() }));
vi.mock('next-auth', () => auth);
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/database.js', () => db);
vi.mock('../../lib/repositories/chantier.repository.js', async () => {
  const { fauxChantierRepo } = await import('../helpers/chantiers.js');
  repos.chantierRepo = fauxChantierRepo();
  return { chantierRepo: repos.chantierRepo };
});
// Élément 1 : sur le chantier 5 ; élément 2 : sur le chantier 6
const surChantier = (id) => {
  if (id === 1) return { id_chantier: 5, quantite: 10, frequence_verification_jours: 90 };
  if (id === 2) return { id_chantier: 6, quantite: 10 };
  throw new NotFoundError('introuvable');
};
const fauxRepo = () => ({
  findById: vi.fn(), findByChantier: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(),
  raw: vi.fn(), transaction: vi.fn(), calculateScore: vi.fn(), findAlertesStock: vi.fn(),
});
vi.mock('../../lib/repositories/incident.repository.js', () => { repos.incidentRepo = fauxRepo(); return { incidentRepo: repos.incidentRepo }; });
vi.mock('../../lib/repositories/checklist.repository.js', () => { repos.checklistRepo = fauxRepo(); return { checklistRepo: repos.checklistRepo }; });
vi.mock('../../lib/repositories/stock-securite.repository.js', () => { repos.stockSecuriteRepo = fauxRepo(); return { stockSecuriteRepo: repos.stockSecuriteRepo }; });

const incidents = await import('../../src/app/api/chantiers/[id]/securite/incidents/route.js');
const incident = await import('../../src/app/api/chantiers/[id]/securite/incidents/[incidentId]/route.js');
const checklists = await import('../../src/app/api/chantiers/[id]/securite/checklists/route.js');
const checklist = await import('../../src/app/api/chantiers/[id]/securite/checklists/[checklistId]/route.js');
const stock = await import('../../src/app/api/chantiers/[id]/securite/stock/route.js');
const mouvements = await import('../../src/app/api/chantiers/[id]/securite/stock/[stockId]/mouvements/route.js');
const verifications = await import('../../src/app/api/chantiers/[id]/securite/stock/[stockId]/verifications/route.js');

let conn;
beforeEach(() => {
  auth.getServerSession.mockReset();
  reinitialiser(repos.chantierRepo);
  for (const r of [repos.incidentRepo, repos.checklistRepo, repos.stockSecuriteRepo]) {
    for (const f of Object.values(r)) f.mockReset();
    r.findById.mockImplementation(async (id) => surChantier(parseInt(id, 10)));
    r.create.mockResolvedValue({ id_incident: 70, id_stock: 71 });
    r.raw.mockResolvedValue([]);
    r.transaction.mockImplementation(async (fn) => fn(fausseConnexion([['INSERT', { insertId: 72 }]])));
  }
  conn = fausseConnexion([['INSERT', { insertId: 73 }]]);
  db.connectDB.mockResolvedValue(conn);
});

const connecte = (role, entreprise = 1) => auth.getServerSession.mockResolvedValue(sessionMembre(role, entreprise));
const ctx = (extra = {}, id = '5') => contexte({ id, ...extra });
const INCIDENT = { type_incident: 'presqu_accident', gravite: 'moyen', date_incident: '2026-10-30T09:00', description: 'Chute d’outil depuis l’échafaudage' };

describe('Incidents', () => {
  const declarer = (corps, id) => incidents.POST(requete('POST', { corps }), ctx({}, id));
  const suivre = (incidentId, corps) => incident.PUT(requete('PUT', { corps }), ctx({ incidentId: String(incidentId) }));

  it('tout membre, ouvrier compris, peut déclarer un incident', async () => {
    connecte(4);
    expect((await lire(await declarer(INCIDENT))).statut).toBe(201);
    expect(repos.incidentRepo.create).toHaveBeenCalledWith(expect.objectContaining({ id_chantier: 5, declare_par: 10, statut: 'declare' }));
  });

  it('400 pour une gravité ou un type hors ENUM', async () => {
    connecte(1);
    expect((await lire(await declarer({ ...INCIDENT, gravite: 'Grave' }))).statut).toBe(400);
    expect((await lire(await declarer({ ...INCIDENT, type_incident: 'incendie' }))).statut).toBe(400);
    expect(repos.incidentRepo.create).not.toHaveBeenCalled();
  });

  it('403 pour le chantier d’une autre entreprise', async () => {
    connecte(4);
    expect((await lire(await declarer(INCIDENT, '6'))).statut).toBe(403);
  });

  it('suivi (statut) : 403 pour l’ouvrier et le conducteur', async () => {
    for (const role of [3, 4]) {
      connecte(role);
      expect((await lire(await suivre(1, { statut: 'clos' }))).statut).toBe(403);
    }
    expect(repos.incidentRepo.update).not.toHaveBeenCalled();
  });

  it('suivi : 200 pour le chef de chantier, 403 pour l’incident d’un autre chantier', async () => {
    connecte(2);
    expect((await lire(await suivre(1, { statut: 'en_enquete' }))).statut).toBe(200);
    expect((await lire(await suivre(2, { statut: 'clos' }))).statut).toBe(403);
  });

  it('suivi : 400 pour un statut hors ENUM ou vide', async () => {
    connecte(1);
    expect((await lire(await suivre(1, { statut: 'ferme' }))).statut).toBe(400);
    expect((await lire(await suivre(1, { statut: '' }))).statut).toBe(400);
  });
});

describe('Checklists', () => {
  const creer = (corps) => checklists.POST(requete('POST', { corps }), ctx());
  const repondre = (checklistId, corps) => checklist.PUT(requete('PUT', { corps }), ctx({ checklistId: String(checklistId) }));
  const ITEMS = [{ question: 'Garde-corps en place ?' }];

  it('création : 403 pour le conducteur et l’ouvrier, 201 pour le chef', async () => {
    connecte(3);
    expect((await lire(await creer({ type_checklist: 'quotidienne', items: ITEMS }))).statut).toBe(403);
    connecte(2);
    expect((await lire(await creer({ type_checklist: 'quotidienne', items: ITEMS }))).statut).toBe(201);
  });

  it('création : 400 pour un type hors ENUM', async () => {
    connecte(1);
    expect((await lire(await creer({ type_checklist: 'hebdomadaire', items: ITEMS }))).statut).toBe(400);
  });

  it('réponses : 403 pour la checklist d’un autre chantier, 400 pour une réponse hors ENUM', async () => {
    connecte(1);
    expect((await lire(await repondre(2, { items: [{ id_item: 1, reponse: 'conforme' }] }))).statut).toBe(403);
    expect((await lire(await repondre(1, { items: [{ id_item: 1, reponse: 'oui' }] }))).statut).toBe(400);
    expect(repos.checklistRepo.update).not.toHaveBeenCalled();
  });

  it('réponses : chaque mise à jour est limitée aux questions de cette checklist', async () => {
    connecte(1);
    await repondre(1, { items: [{ id_item: 9, reponse: 'non_conforme' }] });
    const maj = repos.checklistRepo.raw.mock.calls.find(([sql]) => sql.startsWith('UPDATE ItemChecklist'));
    expect(maj[0]).toMatch(/WHERE id_item = \? AND id_checklist = \?/);
    expect(maj[1].slice(-2)).toEqual([9, 1]);
  });
});

describe('Stock sécurité', () => {
  const ARTICLE = { nom_article: 'Casques', categorie: 'epi', quantite: 20 };

  it('consultation ouverte à l’ouvrier', async () => {
    connecte(4);
    repos.stockSecuriteRepo.findByChantier.mockResolvedValue([]);
    repos.stockSecuriteRepo.findAlertesStock.mockResolvedValue([]);
    const res = await stock.GET(requete('GET'), ctx());
    expect((await lire(res)).statut).toBe(200);
  });

  it('ajout : 403 pour le conducteur, 400 pour une catégorie ou un état hors ENUM', async () => {
    connecte(3);
    expect((await lire(await stock.POST(requete('POST', { corps: ARTICLE }), ctx()))).statut).toBe(403);
    connecte(2);
    expect((await lire(await stock.POST(requete('POST', { corps: { ...ARTICLE, categorie: 'casque' } }), ctx()))).statut).toBe(400);
    expect((await lire(await stock.POST(requete('POST', { corps: { ...ARTICLE, etat: 'abime' } }), ctx()))).statut).toBe(400);
    expect((await lire(await stock.POST(requete('POST', { corps: ARTICLE }), ctx()))).statut).toBe(201);
  });

  it('modification : 403 pour l’article d’un autre chantier, 400 pour un état hors ENUM', async () => {
    connecte(1);
    expect((await lire(await stock.PUT(requete('PUT', { corps: { id_stock: 2, quantite: 3 } }), ctx()))).statut).toBe(403);
    expect((await lire(await stock.PUT(requete('PUT', { corps: { id_stock: 1, etat: 'casse' } }), ctx()))).statut).toBe(400);
    expect(repos.stockSecuriteRepo.update).not.toHaveBeenCalled();
  });

  it('suppression : 403 pour le conducteur et pour l’article d’un autre chantier', async () => {
    const supprimer = (idStock) => stock.DELETE(requete('DELETE', { url: `http://localhost/x?id_stock=${idStock}` }), ctx());
    connecte(3);
    expect((await lire(await supprimer(1))).statut).toBe(403);
    connecte(1);
    expect((await lire(await supprimer(2))).statut).toBe(403);
    expect(repos.stockSecuriteRepo.transaction).not.toHaveBeenCalled();
  });

  it('mouvement : 403 pour l’ouvrier, 400 hors ENUM, 403 pour un article d’un autre chantier', async () => {
    const bouger = (stockId, corps) => mouvements.POST(requete('POST', { corps }), ctx({ stockId: String(stockId) }));
    connecte(4);
    expect((await lire(await bouger(1, { type_mouvement: 'sortie', quantite: 2 }))).statut).toBe(403);
    connecte(2);
    expect((await lire(await bouger(1, { type_mouvement: 'vol', quantite: 2 }))).statut).toBe(400);
    expect((await lire(await bouger(2, { type_mouvement: 'sortie', quantite: 2 }))).statut).toBe(403);
    expect((await lire(await bouger(1, { type_mouvement: 'sortie', quantite: 2 }))).statut).toBe(201);
    expect(repos.stockSecuriteRepo.update).toHaveBeenCalledWith(1, { quantite: 8 });
  });

  it('vérification : 403 pour le conducteur, 400 pour un résultat hors ENUM', async () => {
    const verifier = (corps) => verifications.POST(requete('POST', { corps }), ctx({ stockId: '1' }));
    connecte(3);
    expect((await lire(await verifier({ resultat: 'conforme' }))).statut).toBe(403);
    connecte(1);
    expect((await lire(await verifier({ resultat: 'ok' }))).statut).toBe(400);
    expect((await lire(await verifier({ resultat: 'a_surveiller' }))).statut).toBe(201);
  });
});
