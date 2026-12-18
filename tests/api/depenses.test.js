import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requete, contexte, sessionMembre, lire } from '../helpers/api.js';
import { fauxChantierRepo, reinitialiser } from '../helpers/chantiers.js';

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const repos = vi.hoisted(() => ({ chantierRepo: null, depenseRepo: null }));
vi.mock('next-auth', () => auth);
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/repositories/chantier.repository.js', async () => {
  const { fauxChantierRepo: f } = await import('../helpers/chantiers.js');
  repos.chantierRepo = f();
  return { chantierRepo: repos.chantierRepo };
});
vi.mock('../../lib/repositories/depense.repository.js', () => {
  repos.depenseRepo = {
    findByChantier: vi.fn(),
    create: vi.fn(),
    findOneBy: vi.fn(),
    update: vi.fn(),
  };
  return { depenseRepo: repos.depenseRepo };
});

const { GET, POST, PUT } = await import('../../src/app/api/chantiers/[id]/depenses/route.js');

const DEPENSE = { libelle: 'Ciment', montant: '150000', date_depense: '2026-10-30', categorie: 'materiaux' };

beforeEach(() => {
  auth.getServerSession.mockReset();
  reinitialiser(repos.chantierRepo);
  const d = repos.depenseRepo;
  d.findByChantier.mockReset().mockResolvedValue({ depenses: [], total: 0 });
  d.create.mockReset().mockResolvedValue({ id_depense: 77 });
  d.findOneBy.mockReset().mockResolvedValue(null);
  d.update.mockReset().mockResolvedValue({});
});

const connecte = (role, entreprise = 1) => auth.getServerSession.mockResolvedValue(sessionMembre(role, entreprise));

describe('GET /api/chantiers/[id]/depenses', () => {
  it('401 sans session', async () => {
    auth.getServerSession.mockResolvedValue(null);
    expect((await lire(await GET(requete('GET'), contexte({ id: '5' })))).statut).toBe(401);
  });

  it('403 pour un ouvrier (rôle 4)', async () => {
    connecte(4);
    expect((await lire(await GET(requete('GET'), contexte({ id: '5' })))).statut).toBe(403);
    expect(repos.depenseRepo.findByChantier).not.toHaveBeenCalled();
  });

  it('403 pour le chantier d’une autre entreprise', async () => {
    connecte(1);
    expect((await lire(await GET(requete('GET'), contexte({ id: '6' })))).statut).toBe(403);
    expect(repos.depenseRepo.findByChantier).not.toHaveBeenCalled();
  });

  it('404 pour un chantier inexistant, 400 pour un identifiant invalide', async () => {
    connecte(1);
    expect((await lire(await GET(requete('GET'), contexte({ id: '99' })))).statut).toBe(404);
    expect((await lire(await GET(requete('GET'), contexte({ id: 'abc' })))).statut).toBe(400);
  });

  it('200 pour le conducteur de travaux (rôle 3) de l’entreprise', async () => {
    connecte(3);
    const { statut } = await lire(await GET(requete('GET'), contexte({ id: '5' })));
    expect(statut).toBe(200);
    expect(repos.depenseRepo.findByChantier).toHaveBeenCalledWith(5, expect.any(Object));
  });
});

describe('POST /api/chantiers/[id]/depenses', () => {
  it('201 et dépense rattachée au chantier de l’URL', async () => {
    connecte(3);
    const { statut } = await lire(await POST(requete('POST', { corps: DEPENSE }), contexte({ id: '5' })));
    expect(statut).toBe(201);
    expect(repos.depenseRepo.create).toHaveBeenCalledWith(expect.objectContaining({ id_chantier: 5, cree_par: 10 }));
  });

  it('un id_chantier glissé dans le corps est ignoré', async () => {
    connecte(1);
    await POST(requete('POST', { corps: { ...DEPENSE, id_chantier: 6 } }), contexte({ id: '5' }));
    expect(repos.depenseRepo.create.mock.calls[0][0].id_chantier).toBe(5);
  });

  it('chantier terminé ou annulé : 409 CHANTIER_CLOS, rien n’est créé', async () => {
    connecte(1);
    for (const statut of ['termine', 'annule']) {
      repos.chantierRepo.findById.mockResolvedValueOnce({ id_chantier: 5, id_entreprise: 1, numero: 5, statut });
      const { statut: code, corps } = await lire(await POST(requete('POST', { corps: DEPENSE }), contexte({ id: '5' })));
      expect(code, statut).toBe(409);
      expect(corps.error.code).toBe('CHANTIER_CLOS');
    }
    expect(repos.depenseRepo.create).not.toHaveBeenCalled();
  });

  it('403 sur le chantier d’une autre entreprise, rien n’est créé', async () => {
    connecte(1);
    expect((await lire(await POST(requete('POST', { corps: DEPENSE }), contexte({ id: '6' })))).statut).toBe(403);
    expect(repos.depenseRepo.create).not.toHaveBeenCalled();
  });
});

describe('PUT /api/chantiers/[id]/depenses (validation)', () => {
  it('403 pour le chef de chantier (rôle 2) : validation réservée à l’admin', async () => {
    connecte(2);
    const res = await PUT(requete('PUT', { corps: { id_depense: 1, statut: 'validee' } }), contexte({ id: '5' }));
    expect((await lire(res)).statut).toBe(403);
  });

  it('404 pour une dépense d’un autre chantier, rien n’est modifié', async () => {
    connecte(1);
    const res = await PUT(requete('PUT', { corps: { id_depense: 300, statut: 'validee' } }), contexte({ id: '5' }));
    expect((await lire(res)).statut).toBe(404);
    expect(repos.depenseRepo.findOneBy).toHaveBeenCalledWith('id_depense = ? AND id_chantier = ?', [300, 5]);
    expect(repos.depenseRepo.update).not.toHaveBeenCalled();
  });

  it('200 pour une dépense du chantier', async () => {
    connecte(1);
    repos.depenseRepo.findOneBy.mockResolvedValue({ id_depense: 300, id_chantier: 5 });
    const res = await PUT(requete('PUT', { corps: { id_depense: 300, statut: 'rejetee' } }), contexte({ id: '5' }));
    expect((await lire(res)).statut).toBe(200);
    expect(repos.depenseRepo.update).toHaveBeenCalledWith(300, { statut: 'rejetee', valide_par: 10 });
  });

  it('chantier terminé : une dépense en attente se valide encore', async () => {
    connecte(1);
    repos.chantierRepo.findById.mockResolvedValueOnce({ id_chantier: 5, id_entreprise: 1, numero: 5, statut: 'termine' });
    repos.depenseRepo.findOneBy.mockResolvedValue({ id_depense: 300, id_chantier: 5 });
    const res = await PUT(requete('PUT', { corps: { id_depense: 300, statut: 'validee' } }), contexte({ id: '5' }));
    expect((await lire(res)).statut).toBe(200);
  });

  it('400 pour un statut hors ENUM', async () => {
    connecte(1);
    const res = await PUT(requete('PUT', { corps: { id_depense: 300, statut: 'payee' } }), contexte({ id: '5' }));
    expect((await lire(res)).statut).toBe(400);
  });
});
