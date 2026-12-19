import { describe, it, expect, vi, beforeEach } from 'vitest';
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
vi.mock('../../lib/repositories/tache.repository.js', () => {
  repos.tacheRepo = {
    findByChantier: vi.fn(), create: vi.fn(), findById: vi.fn(), update: vi.fn(), delete: vi.fn(), raw: vi.fn(),
  };
  return { tacheRepo: repos.tacheRepo };
});
vi.mock('../../lib/import-taches-service.js', () => ({ resolveLotId: vi.fn(async () => null) }));

const { GET, POST, PUT, DELETE } = await import('../../src/app/api/chantiers/[id]/taches/route.js');

// Lot 3 sur le chantier 5 ; membre 10 dans l'entreprise 1 ; tâche 40 sur le chantier 5, tâche 41 sur le chantier 6
function lignesExistantes(sql, [id, parent]) {
  if (sql.includes('FROM Lot')) return id === 3 && parent === 5 ? [{ 1: 1 }] : [];
  if (sql.includes('FROM Utilisateur')) return id === 10 && Number(parent) === 1 ? [{ 1: 1 }] : [];
  return [];
}
// Tâche 40 : en cours à 30 % sur le chantier 5
const TACHES = { 40: { id_tache: 40, id_chantier: 5, statut: 'en_cours', pourcentage: 30 }, 41: { id_tache: 41, id_chantier: 6 } };

beforeEach(() => {
  auth.getServerSession.mockReset();
  reinitialiser(repos.chantierRepo);
  const t = repos.tacheRepo;
  t.findByChantier.mockReset().mockResolvedValue([]);
  t.create.mockReset().mockResolvedValue({ id_tache: 50 });
  t.update.mockReset().mockResolvedValue({});
  t.delete.mockReset().mockResolvedValue({});
  t.raw.mockReset().mockImplementation(async (sql, params) => lignesExistantes(sql, params));
  t.findById.mockReset().mockImplementation(async (id) => {
    const tache = TACHES[parseInt(id, 10)];
    if (!tache) throw new NotFoundError('Tache introuvable');
    return tache;
  });
});

const connecte = (role) => auth.getServerSession.mockResolvedValue(sessionMembre(role, 1));
const creer = (corps, id = '5') => POST(requete('POST', { corps }), contexte({ id }));

describe('GET /api/chantiers/[id]/taches', () => {
  it('lecture ouverte à tout membre, y compris l’ouvrier', async () => {
    connecte(4);
    expect((await lire(await GET(requete('GET'), contexte({ id: '5' })))).statut).toBe(200);
  });

  it('403 pour le chantier d’une autre entreprise', async () => {
    connecte(1);
    expect((await lire(await GET(requete('GET'), contexte({ id: '6' })))).statut).toBe(403);
  });
});

describe('POST /api/chantiers/[id]/taches', () => {
  it('403 pour le conducteur de travaux (rôle 3)', async () => {
    connecte(3);
    expect((await lire(await creer({ nom: 'Coffrage' }))).statut).toBe(403);
  });

  it('201 avec un lot du chantier et un membre de l’entreprise', async () => {
    connecte(2);
    const { statut } = await lire(await creer({ nom: 'Coffrage', id_lot: 3, assignee_a: 10 }));
    expect(statut).toBe(201);
    expect(repos.tacheRepo.create).toHaveBeenCalledWith(expect.objectContaining({ id_chantier: 5, id_lot: 3, assignee_a: 10 }));
  });

  it('400 pour un lot d’un autre chantier', async () => {
    connecte(1);
    const { statut, corps } = await lire(await creer({ nom: 'Coffrage', id_lot: 8 }));
    expect(statut).toBe(400);
    expect(corps.error.message).toBe('Lot introuvable sur ce chantier');
    expect(repos.tacheRepo.create).not.toHaveBeenCalled();
  });

  it('400 pour une personne assignée hors de l’entreprise', async () => {
    connecte(1);
    const { statut } = await lire(await creer({ nom: 'Coffrage', assignee_a: 99 }));
    expect(statut).toBe(400);
    expect(repos.tacheRepo.create).not.toHaveBeenCalled();
  });

  it('400 pour une fin avant le début', async () => {
    connecte(1);
    const { statut } = await lire(await creer({ nom: 'Coffrage', date_debut: '2026-11-10', date_fin_prevue: '2026-11-01' }));
    expect(statut).toBe(400);
  });

  it('statut et avancement cohérents : en cours sans avancement refusé (constat 6.1)', async () => {
    connecte(1);
    const res = await lire(await creer({ nom: 'Coffrage', statut: 'en_cours', pourcentage: 0 }));
    expect(res.statut).toBe(400);
    expect(res.corps.error.message).toBe('Choisissez le pourcentage d’avancement des travaux');
    expect((await lire(await creer({ nom: 'Coffrage', pourcentage: 20 }))).statut).toBe(400); // à faire par défaut
    expect((await lire(await creer({ nom: 'Coffrage', statut: 'en_cours', pourcentage: 150 }))).statut).toBe(400);
    expect(repos.tacheRepo.create).not.toHaveBeenCalled();
    expect((await lire(await creer({ nom: 'Coffrage', statut: 'en_cours', pourcentage: 25 }))).statut).toBe(201);
    expect((await lire(await creer({ nom: 'Coffrage', statut: 'termine', pourcentage: 0 }))).statut).toBe(201);
  });
});

describe('PUT /api/chantiers/[id]/taches', () => {
  const modifier = (corps, id = '5') => PUT(requete('PUT', { corps }), contexte({ id }));

  it('403 pour une tâche d’un autre chantier passée par l’URL du sien', async () => {
    connecte(1);
    expect((await lire(await modifier({ id_tache: 41, nom: 'Piraté' }))).statut).toBe(403);
    expect(repos.tacheRepo.update).not.toHaveBeenCalled();
  });

  it('accepte une tâche du chantier', async () => {
    connecte(1);
    expect((await lire(await modifier({ id_tache: 40, nom: 'Coffrage poteaux' }))).statut).toBe(200);
  });

  it('avancement contrôlé avec le statut déjà enregistré (tâche en cours à 30 %)', async () => {
    connecte(1);
    expect((await lire(await modifier({ id_tache: 40, pourcentage: 0 }))).statut).toBe(400);
    expect((await lire(await modifier({ id_tache: 40, statut: 'a_faire' }))).statut).toBe(400);
    expect((await lire(await modifier({ id_tache: 40, pourcentage: 100 }))).statut).toBe(400);
    expect(repos.tacheRepo.update).not.toHaveBeenCalled();
    expect((await lire(await modifier({ id_tache: 40, pourcentage: 60 }))).statut).toBe(200);
    expect((await lire(await modifier({ id_tache: 40, statut: 'a_faire', pourcentage: 0 }))).statut).toBe(200);
    expect((await lire(await modifier({ id_tache: 40, statut: 'termine' }))).statut).toBe(200);
  });

  it('refuse de réaffecter la tâche à un lot d’un autre chantier', async () => {
    connecte(1);
    const { statut } = await lire(await modifier({ id_tache: 40, id_lot: 8 }));
    expect(statut).toBe(400);
    expect(repos.tacheRepo.update).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/chantiers/[id]/taches', () => {
  const supprimer = (corps, id = '5') => DELETE(requete('DELETE', { corps }), contexte({ id }));

  it('403 pour une tâche d’un autre chantier, rien n’est supprimé', async () => {
    connecte(1);
    expect((await lire(await supprimer({ id_tache: 41 }))).statut).toBe(403);
    expect(repos.tacheRepo.delete).not.toHaveBeenCalled();
  });

  it('403 pour l’ouvrier, même sur une tâche du chantier', async () => {
    connecte(4);
    expect((await lire(await supprimer({ id_tache: 40 }))).statut).toBe(403);
  });
});
