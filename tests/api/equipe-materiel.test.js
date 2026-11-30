import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
vi.mock('../../lib/plan-guard.js', () => ({ checkFeature: vi.fn(async () => {}) }));
vi.mock('../../lib/repositories/chantier.repository.js', async () => {
  const { fauxChantierRepo } = await import('../helpers/chantiers.js');
  repos.chantierRepo = fauxChantierRepo();
  return { chantierRepo: repos.chantierRepo };
});
// Ouvrier / matériel 1 : entreprise 1 ; 2 : entreprise 2
const parEntreprise = (id) => {
  if (![1, 2].includes(id)) throw new NotFoundError('introuvable');
  return { id_entreprise: id };
};
vi.mock('../../lib/repositories/ouvrier.repository.js', () => {
  repos.ouvrierRepo = { findById: vi.fn(), findByChantier: vi.fn() };
  return { ouvrierRepo: repos.ouvrierRepo };
});
vi.mock('../../lib/repositories/materiel.repository.js', () => {
  repos.materielRepo = { findById: vi.fn() };
  return { materielRepo: repos.materielRepo };
});

const equipe = await import('../../src/app/api/chantiers/[id]/equipe/route.js');
const materiel = await import('../../src/app/api/chantiers/[id]/materiel/route.js');

// Affectation 30 : ouvrier 1 sur le chantier 5 depuis le 1er octobre 2026 (aujourd'hui : 31 octobre)
const AFFECTATION_30 = { id_affectation: 30, id_chantier: 5, id_ouvrier: 1, date_debut: '2026-10-01', date_fin: null };
let conn;
let autresAffectations;
let dejaPointe;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 31, 10, 0));
  auth.getServerSession.mockReset();
  reinitialiser(repos.chantierRepo);
  repos.ouvrierRepo.findById.mockReset().mockImplementation(async (id) => parEntreprise(id));
  repos.materielRepo.findById.mockReset().mockImplementation(async (id) => parEntreprise(id));
  autresAffectations = [];
  dejaPointe = true;
  // Affectation 30 sur le chantier 5 ; toute autre : introuvable, aucune ligne touchée
  conn = fausseConnexion([
    ['SELECT * FROM AffectationChantier', (sql, [idAff, chantier]) => (idAff === 30 && chantier === 5 ? [AFFECTATION_30] : [])],
    ['SELECT id_affectation, date_debut, date_fin FROM AffectationChantier', () => autresAffectations],
    ['FROM Pointage', () => (dejaPointe ? [{ 1: 1 }] : [])],
    ['INSERT', { insertId: 99 }],
    [/WHERE id_affectation = \? AND id_chantier = \?/, (sql, params) => ({ affectedRows: params.includes(30) && params.includes(5) ? 1 : 0 })],
  ]);
  db.connectDB.mockResolvedValue(conn);
});
afterEach(() => vi.useRealTimers());

const connecte = (role) => auth.getServerSession.mockResolvedValue(sessionMembre(role, 1));
const ctx = (id = '5') => contexte({ id });

describe('Équipe du chantier', () => {
  const affecter = (corps, id) => equipe.POST(requete('POST', { corps }), ctx(id));
  const retirer = (idAff, id) => equipe.DELETE(requete('DELETE', { url: `http://localhost/x?id_affectation=${idAff}` }), ctx(id));

  it.each([3, 4])('403 pour le rôle %i, rien n’est inséré', async (role) => {
    connecte(role);
    expect((await lire(await affecter({ id_ouvrier: 1, date_debut: '2026-10-01' }))).statut).toBe(403);
    expect(conn.metier('INSERT')).toHaveLength(0);
  });

  it('201 pour le chef de chantier (rôle 2)', async () => {
    connecte(2);
    expect((await lire(await affecter({ id_ouvrier: 1, date_debut: '2026-10-01' }))).statut).toBe(201);
    expect(conn.trouver('INSERT')[0].params.slice(0, 2)).toEqual([5, 1]);
  });

  it('403 pour un ouvrier d’une autre entreprise', async () => {
    connecte(1);
    expect((await lire(await affecter({ id_ouvrier: 2, date_debut: '2026-10-01' }))).statut).toBe(403);
    expect(conn.metier('INSERT')).toHaveLength(0);
  });

  it('403 pour le chantier d’une autre entreprise', async () => {
    connecte(1);
    expect((await lire(await affecter({ id_ouvrier: 1, date_debut: '2026-10-01' }, '6'))).statut).toBe(403);
  });

  it('retrait : limité aux affectations de ce chantier', async () => {
    connecte(2);
    expect((await lire(await retirer(30))).statut).toBe(200);
    expect((await lire(await retirer(31))).statut).toBe(400);
    expect((await lire(await retirer(30, '6'))).statut).toBe(403);
  });

  it('retrait d’un ouvrier déjà pointé : affectation terminée aujourd’hui, pas supprimée', async () => {
    connecte(2);
    const { corps } = await lire(await retirer(30));
    expect(corps.data.terminee).toBe(true);
    expect(conn.trouver('DELETE')).toHaveLength(0);
    expect(conn.trouver('SET date_fin = ?')[0].params).toEqual(['2026-10-31', 30, 5]);
    expect(conn.trouver('FROM Pointage')[0].params).toEqual([1, 5, '2026-10-01', '2026-10-31']);
  });

  it('retrait d’un ouvrier jamais pointé : affectation supprimée', async () => {
    dejaPointe = false;
    connecte(2);
    expect((await lire(await retirer(30))).corps.data.terminee).toBe(false);
    expect(conn.trouver('DELETE FROM AffectationChantier')).toHaveLength(1);
  });

  it('affectation avec date de fin ; dates invalides ou fin avant début refusées', async () => {
    connecte(2);
    expect((await lire(await affecter({ id_ouvrier: 1, date_debut: '2026-10-01', date_fin: '2026-10-15' }))).statut).toBe(201);
    expect(conn.trouver('INSERT')[0].params).toEqual([5, 1, '2026-10-01', '2026-10-15', null]);
    for (const corps of [
      { id_ouvrier: 1, date_debut: '2026-02-30' },
      { id_ouvrier: 1, date_debut: '2026-10-10', date_fin: '2026-10-01' },
      { id_ouvrier: 1, date_debut: '2026-10-01', date_fin: '15/10/2026' },
      { id_ouvrier: '1abc', date_debut: '2026-10-01' },
    ]) {
      expect((await lire(await affecter(corps))).statut, JSON.stringify(corps)).toBe(400);
    }
    expect(conn.trouver('INSERT')).toHaveLength(1);
  });

  it('affectation qui chevauche une autre période du même ouvrier : 409', async () => {
    autresAffectations = [{ id_affectation: 30, date_debut: '2026-10-01', date_fin: null }];
    connecte(2);
    expect((await lire(await affecter({ id_ouvrier: 1, date_debut: '2026-12-01' }))).statut).toBe(409);
    autresAffectations = [{ id_affectation: 30, date_debut: '2026-10-01', date_fin: '2026-10-20' }];
    expect((await lire(await affecter({ id_ouvrier: 1, date_debut: '2026-10-21' }))).statut).toBe(201);
  });

  it('modification : dates et rôle d’une affectation de ce chantier seulement', async () => {
    const modifier = (corps, id) => equipe.PUT(requete('PUT', { corps }), ctx(id));
    connecte(2);
    expect((await lire(await modifier({ id_affectation: 30, date_debut: '2026-09-15', date_fin: '2026-10-31', role_chantier: 'Maçon' }))).statut).toBe(200);
    const [maj] = conn.trouver('SET date_debut = ?, date_fin = ?');
    expect(maj.params).toEqual(['2026-09-15', '2026-10-31', 'Maçon', 30, 5]);
    // Les autres périodes du même ouvrier sont lues sans celle qu'on modifie
    expect(conn.trouver('id_affectation != ?')[0].params).toEqual([5, 1, 30]);
    expect((await lire(await modifier({ id_affectation: 31, date_debut: '2026-09-15' }))).statut).toBe(400);
    expect((await lire(await modifier({ id_affectation: 30, date_debut: '2026-09-15' }, '6'))).statut).toBe(403);
    connecte(3);
    expect((await lire(await modifier({ id_affectation: 30, date_debut: '2026-09-15' }))).statut).toBe(403);
  });

  it('retrait : 403 pour le conducteur de travaux', async () => {
    connecte(3);
    expect((await lire(await retirer(30))).statut).toBe(403);
    expect(conn.metier()).toHaveLength(0);
  });

  it('consultation ouverte à tout membre', async () => {
    connecte(4);
    repos.ouvrierRepo.findByChantier.mockResolvedValue([]);
    expect((await lire(await equipe.GET(requete('GET'), ctx()))).statut).toBe(200);
  });
});

describe('Matériel du chantier', () => {
  const sortir = (corps, id) => materiel.POST(requete('POST', { corps }), ctx(id));
  const rendre = (corps, id) => materiel.PUT(requete('PUT', { corps }), ctx(id));

  it('403 pour l’ouvrier, rien n’est inséré', async () => {
    connecte(4);
    expect((await lire(await sortir({ id_materiel: 1, date_sortie: '2026-10-01' }))).statut).toBe(403);
    expect(conn.metier('INSERT')).toHaveLength(0);
  });

  it('201 pour le chef de chantier, 403 pour le matériel d’une autre entreprise', async () => {
    connecte(2);
    expect((await lire(await sortir({ id_materiel: 1, date_sortie: '2026-10-01' }))).statut).toBe(201);
    expect((await lire(await sortir({ id_materiel: 2, date_sortie: '2026-10-01' }))).statut).toBe(403);
  });

  it('retour : 403 pour le conducteur, limité aux affectations du chantier', async () => {
    connecte(3);
    expect((await lire(await rendre({ id_affectation: 30 }))).statut).toBe(403);
    connecte(1);
    expect((await lire(await rendre({ id_affectation: 30 }))).statut).toBe(200);
    expect((await lire(await rendre({ id_affectation: 31 }))).statut).toBe(400);
  });
});
