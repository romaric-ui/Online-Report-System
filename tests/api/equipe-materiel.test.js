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

let conn;
beforeEach(() => {
  auth.getServerSession.mockReset();
  reinitialiser(repos.chantierRepo);
  repos.ouvrierRepo.findById.mockReset().mockImplementation(async (id) => parEntreprise(id));
  repos.materielRepo.findById.mockReset().mockImplementation(async (id) => parEntreprise(id));
  // Affectation 30 sur le chantier 5 ; toute autre : aucune ligne touchée
  conn = fausseConnexion([
    ['INSERT', { insertId: 99 }],
    [/WHERE id_affectation = \? AND id_chantier = \?/, (sql, params) => ({ affectedRows: params.includes(30) && params.includes(5) ? 1 : 0 })],
  ]);
  db.connectDB.mockResolvedValue(conn);
});

const connecte = (role) => auth.getServerSession.mockResolvedValue(sessionMembre(role, 1));
const ctx = (id = '5') => contexte({ id });

describe('Équipe du chantier', () => {
  const affecter = (corps, id) => equipe.POST(requete('POST', { corps }), ctx(id));
  const retirer = (idAff, id) => equipe.DELETE(requete('DELETE', { url: `http://localhost/x?id_affectation=${idAff}` }), ctx(id));

  it.each([3, 4])('403 pour le rôle %i, rien n’est inséré', async (role) => {
    connecte(role);
    expect((await lire(await affecter({ id_ouvrier: 1, date_debut: '2026-10-01' }))).statut).toBe(403);
    expect(conn.trouver('INSERT')).toHaveLength(0);
  });

  it('201 pour le chef de chantier (rôle 2)', async () => {
    connecte(2);
    expect((await lire(await affecter({ id_ouvrier: 1, date_debut: '2026-10-01' }))).statut).toBe(201);
    expect(conn.trouver('INSERT')[0].params.slice(0, 2)).toEqual([5, 1]);
  });

  it('403 pour un ouvrier d’une autre entreprise', async () => {
    connecte(1);
    expect((await lire(await affecter({ id_ouvrier: 2, date_debut: '2026-10-01' }))).statut).toBe(403);
    expect(conn.trouver('INSERT')).toHaveLength(0);
  });

  it('403 pour le chantier d’une autre entreprise', async () => {
    connecte(1);
    expect((await lire(await affecter({ id_ouvrier: 1, date_debut: '2026-10-01' }, '6'))).statut).toBe(403);
  });

  it('retrait : limité aux affectations de ce chantier', async () => {
    connecte(2);
    expect((await lire(await retirer(30))).statut).toBe(200);
    expect((await lire(await retirer(31))).statut).toBe(400);
  });

  it('retrait : 403 pour le conducteur de travaux', async () => {
    connecte(3);
    expect((await lire(await retirer(30))).statut).toBe(403);
    expect(conn.requetes).toHaveLength(0);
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
    expect(conn.trouver('INSERT')).toHaveLength(0);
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
