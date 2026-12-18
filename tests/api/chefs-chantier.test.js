import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { requete, contexte, sessionMembre, lire } from '../helpers/api.js';
import { reinitialiser, MEMBRES, fauxChantierRepo } from '../helpers/chantiers.js';
import { AuthorizationError } from '../../lib/errors/index.js';

// Chef de chantier (rôle 2) et ouvrier (rôle 4) limités aux chantiers qui leur sont affectés (table ChantierMembre).
// Par défaut (helpers/chantiers.js), le compte 10 est affecté au chantier 5.

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const repos = vi.hoisted(() => ({}));
const stockage = vi.hoisted(() => ({ lireFichier: vi.fn() }));
const journal = vi.hoisted(() => ({ journaliser: vi.fn() }));
vi.mock('next-auth', () => auth);
vi.mock('../../lib/journal-securite.js', () => journal);
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/plan-guard.js', () => ({ checkPlanLimit: vi.fn(async () => {}), checkFeature: vi.fn(async () => {}) }));
vi.mock('../../lib/repositories/chantier.repository.js', async () => {
  const { fauxChantierRepo } = await import('../helpers/chantiers.js');
  repos.chantierRepo = { ...fauxChantierRepo(), findByEntreprise: vi.fn(), creerNumerote: vi.fn() };
  return { chantierRepo: repos.chantierRepo };
});
vi.mock('../../lib/repositories/document.repository.js', () => ({ documentRepo: { findOneBy: vi.fn(async () => null) } }));
vi.mock('../../lib/fichiers.js', () => stockage);

const tenant = await import('../../lib/tenant.js');
const chefs = await import('../../src/app/api/chantiers/[id]/chefs/route.js');
const liste = await import('../../src/app/api/chantiers/route.js');
const fichiers = await import('../../src/app/api/fichiers/[...chemin]/route.js');

// Comptes de l'entreprise 1 : 20 et 21 chefs actifs, 22 chef bloqué, 23 conducteur, 24 ouvrier ; 30 chef de l'entreprise 2
const COMPTES = {
  20: { id_entreprise: 1, role: 2, statut: 'actif' },
  21: { id_entreprise: 1, role: 2, statut: 'actif' },
  22: { id_entreprise: 1, role: 2, statut: 'bloque' },
  23: { id_entreprise: 1, role: 3, statut: 'actif' },
  24: { id_entreprise: 1, role: 4, statut: 'actif' },
  30: { id_entreprise: 2, role: 2, statut: 'actif' },
};

const membreParDefaut = fauxChantierRepo().raw.getMockImplementation();

beforeEach(() => {
  auth.getServerSession.mockReset();
  journal.journaliser.mockReset();
  reinitialiser(repos.chantierRepo);
  repos.chantierRepo.raw.mockImplementation(async (sql, params) => {
    if (sql.includes('FROM Utilisateur') && sql.includes('LIMIT 1')) {
      const [id, entreprise, roles] = params;
      const c = COMPTES[id];
      return c && c.id_entreprise === entreprise && roles.includes(c.role) && c.statut !== 'bloque' ? [{ id_utilisateur: id }] : [];
    }
    if (sql.startsWith('INSERT IGNORE INTO ChantierMembre')) { MEMBRES.add(`${params[0]}:${params[1]}`); return []; }
    if (sql.startsWith('DELETE FROM ChantierMembre')) { MEMBRES.delete(`${params[0]}:${params[1]}`); return []; }
    return membreParDefaut(sql, params);
  });
  repos.chantierRepo.findByEntreprise.mockReset().mockResolvedValue({ data: [], pagination: {} });
  repos.chantierRepo.creerNumerote.mockReset().mockResolvedValue({ id_chantier: 77, numero: 3 });
  stockage.lireFichier.mockReset().mockResolvedValue({ contenu: 'JPG', entetes: {} });
});

const connecte = (role, id = 10) => auth.getServerSession.mockResolvedValue(sessionMembre(role, 1, id));
const ctx = (id = '5') => contexte({ id });

describe('lib/tenant : accès d’un chef de chantier', () => {
  it('verifyChantierAcces : chef affecté accepté, chef non affecté refusé (403)', async () => {
    await expect(tenant.verifyChantierAcces(5, sessionMembre(2, 1, 10))).resolves.toMatchObject({ id_chantier: 5 });
    await expect(tenant.verifyChantierAcces(5, sessionMembre(2, 1, 11))).rejects.toThrow(AuthorizationError);
  });

  it('verifyChantierAcces : ouvrier affecté accepté, ouvrier non affecté refusé (403)', async () => {
    await expect(tenant.verifyChantierAcces(5, sessionMembre(4, 1, 10))).resolves.toMatchObject({ id_chantier: 5 });
    await expect(tenant.verifyChantierAcces(5, sessionMembre(4, 1, 11))).rejects.toThrow(AuthorizationError);
  });

  it('verifyChantierAcces : admin et conducteur voient tous les chantiers de l’entreprise', async () => {
    for (const role of [1, 3]) {
      await expect(tenant.verifyChantierAcces(5, sessionMembre(role, 1, 11))).resolves.toMatchObject({ id_chantier: 5 });
    }
  });

  it('verifyChantierAcces : l’affectation ne donne pas accès au chantier d’une autre entreprise', async () => {
    MEMBRES.add('6:10');
    await expect(tenant.verifyChantierAcces(6, sessionMembre(2, 1, 10))).rejects.toThrow(AuthorizationError);
  });

  it('peutVoirChantier suit les mêmes règles sans lever', async () => {
    const c5 = { id_chantier: 5, id_entreprise: 1 };
    expect(await tenant.peutVoirChantier(c5, sessionMembre(2, 1, 10))).toBe(true);
    expect(await tenant.peutVoirChantier(c5, sessionMembre(2, 1, 11))).toBe(false);
    expect(await tenant.peutVoirChantier(c5, sessionMembre(3, 1, 11))).toBe(true);
    expect(await tenant.peutVoirChantier(c5, sessionMembre(1, 2, 11))).toBe(false);
    expect(await tenant.peutVoirChantier(null, sessionMembre(1, 1))).toBe(false);
  });

  it('filtreChantiersVisibles : vide hors chef, sous-requête sur le compte pour un chef', () => {
    expect(tenant.filtreChantiersVisibles(sessionMembre(1, 1, 10))).toBe('');
    expect(tenant.filtreChantiersVisibles(sessionMembre(3, 1, 10))).toBe('');
    for (const role of [2, 4]) {
      expect(tenant.filtreChantiersVisibles(sessionMembre(role, 1, 10), 'c.id_chantier'))
        .toBe(' AND c.id_chantier IN (SELECT id_chantier FROM ChantierMembre WHERE id_utilisateur = 10)');
    }
  });

  it('filtreChantiersVisibles : identifiant de session non entier refusé (rien n’est inséré dans le SQL)', () => {
    expect(() => tenant.filtreChantiersVisibles(sessionMembre(2, 1, '10 OR 1=1'))).toThrow();
    expect(() => tenant.filtreChantiersVisibles(sessionMembre(2, 1, 0))).toThrow();
  });
});

describe('Routes de chantier : aucune ne contourne verifyChantierAcces', () => {
  const fichiersDe = (dossier) => readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    return statSync(chemin).isDirectory() ? fichiersDe(chemin) : [chemin];
  });

  it('pas d’appel direct à verifyChantierEntreprise sous src/app/api', () => {
    const fautifs = fichiersDe('src/app/api')
      .filter((f) => f.endsWith('.js') && readFileSync(f, 'utf8').includes('verifyChantierEntreprise'));
    expect(fautifs).toEqual([]);
  });
});

describe('GET /api/chantiers', () => {
  it('filtre la liste d’un chef ou d’un ouvrier sur ses chantiers affectés', async () => {
    for (const role of [2, 4]) {
      repos.chantierRepo.findByEntreprise.mockClear();
      connecte(role);
      expect((await lire(await liste.GET(requete('GET')))).statut).toBe(200);
      expect(repos.chantierRepo.findByEntreprise.mock.calls[0][1].filtre).toContain('ChantierMembre WHERE id_utilisateur = 10');
    }
  });

  it('ne filtre pas pour l’admin ni le conducteur', async () => {
    for (const role of [1, 3]) {
      repos.chantierRepo.findByEntreprise.mockClear();
      connecte(role);
      await liste.GET(requete('GET'));
      expect(repos.chantierRepo.findByEntreprise.mock.calls[0][1].filtre).toBe('');
    }
  });
});

describe('POST /api/chantiers', () => {
  const creer = () => liste.POST(requete('POST', { corps: { nom: 'Entrepôt' } }));

  it('un chef qui crée un chantier en devient membre', async () => {
    connecte(2);
    expect((await lire(await creer())).statut).toBe(201);
    expect(MEMBRES.has('77:10')).toBe(true);
  });

  it('l’admin qui crée un chantier n’y est pas inscrit (il voit déjà tout)', async () => {
    connecte(1);
    expect((await lire(await creer())).statut).toBe(201);
    expect(MEMBRES.has('77:10')).toBe(false);
  });
});

describe('/api/chantiers/[id]/chefs', () => {
  const affecter = (id_utilisateur, id = '5') => chefs.POST(requete('POST', { corps: { id_utilisateur } }), ctx(id));
  const retirer = (id_utilisateur, id = '5') => chefs.DELETE(
    requete('DELETE', { url: `http://localhost/api/chantiers/${id}/chefs?id_utilisateur=${id_utilisateur}` }), ctx(id));

  it('401 sans session', async () => {
    auth.getServerSession.mockResolvedValue(null);
    expect((await lire(await chefs.GET(requete('GET'), ctx()))).statut).toBe(401);
    expect((await lire(await affecter(20))).statut).toBe(401);
  });

  it('GET : chef affecté accepté, chef non affecté 403', async () => {
    connecte(2, 10);
    expect((await lire(await chefs.GET(requete('GET'), ctx()))).statut).toBe(200);
    connecte(2, 11);
    expect((await lire(await chefs.GET(requete('GET'), ctx()))).statut).toBe(403);
  });

  it('GET : chefs invités du chantier visibles par l’admin seul, limités à son entreprise', async () => {
    const INVITE = { id_invitation: 12, email: 'koffi@chantier.bj' };
    const parDefaut = repos.chantierRepo.raw.getMockImplementation();
    repos.chantierRepo.raw.mockImplementation(async (sql, params) => (
      sql.includes('FROM InvitationChantier') ? [INVITE] : parDefaut(sql, params)));
    connecte(1);
    const { corps } = await lire(await chefs.GET(requete('GET'), ctx()));
    expect(corps.data.invites).toEqual([INVITE]);
    const [lecture] = repos.chantierRepo.raw.mock.calls.filter(([sql]) => sql.includes('FROM InvitationChantier'));
    expect(lecture[0]).toContain("i.statut = 'en_attente'");
    expect(lecture[1]).toEqual([5, 1]);

    repos.chantierRepo.raw.mockClear();
    connecte(2, 10);
    expect((await lire(await chefs.GET(requete('GET'), ctx()))).corps.data.invites).toEqual([]);
    expect(repos.chantierRepo.raw.mock.calls.some(([sql]) => sql.includes('InvitationChantier'))).toBe(false);
  });

  it('POST : l’admin affecte un chef actif de son entreprise', async () => {
    connecte(1);
    expect((await lire(await affecter(20))).statut).toBe(201);
    expect(MEMBRES.has('5:20')).toBe(true);
    expect(journal.journaliser).toHaveBeenCalledWith('chef_affecte', expect.objectContaining({ cibleId: 20, detail: 'chantier 5' }));
  });

  it('POST : l’admin affecte un ouvrier actif de son entreprise', async () => {
    connecte(1);
    expect((await lire(await affecter(24))).statut).toBe(201);
    expect(MEMBRES.has('5:24')).toBe(true);
  });

  it('POST : réservé à l’admin de l’entreprise (refus journalisés)', async () => {
    for (const role of [2, 3, 4]) {
      connecte(role);
      expect((await lire(await affecter(20))).statut, `rôle ${role}`).toBe(403);
    }
    expect(MEMBRES.has('5:20')).toBe(false);
    await vi.waitFor(() => expect(
      journal.journaliser.mock.calls.filter(([type]) => type === 'acces_refuse')
    ).toHaveLength(3));
    expect(journal.journaliser).not.toHaveBeenCalledWith('chef_affecte', expect.anything());
  });

  it('POST : refuse un conducteur, un chef bloqué ou le chef d’une autre entreprise', async () => {
    connecte(1);
    for (const cible of [23, 22, 30, 999]) {
      expect((await lire(await affecter(cible))).statut, `compte ${cible}`).toBe(400);
      expect(MEMBRES.has(`5:${cible}`)).toBe(false);
    }
  });

  it('POST : identifiant invalide refusé, chantier d’une autre entreprise 403', async () => {
    connecte(1);
    expect((await lire(await affecter('20 OR 1=1'))).statut).toBe(400);
    expect((await lire(await affecter(30, '6'))).statut).toBe(403);
  });

  it('DELETE : l’admin retire un chef, qui perd l’accès', async () => {
    MEMBRES.add('5:20');
    connecte(1);
    expect((await lire(await retirer(20))).statut).toBe(200);
    expect(journal.journaliser).toHaveBeenCalledWith('chef_retire', expect.objectContaining({ cibleId: 20 }));
    connecte(2, 20);
    expect((await lire(await chefs.GET(requete('GET'), ctx()))).statut).toBe(403);
  });

  it('DELETE : réservé à l’admin', async () => {
    connecte(2, 10);
    expect((await lire(await retirer(10))).statut).toBe(403);
    expect(MEMBRES.has('5:10')).toBe(true);
  });
});

describe('GET /api/fichiers : chef non affecté', () => {
  const ouvrir = () => fichiers.GET(requete('GET'), contexte({ chemin: ['chantiers', '5', 'photos', 'a.jpg'] }));

  it('chef affecté : fichier servi', async () => {
    connecte(2, 10);
    expect((await lire(await ouvrir())).statut).toBe(200);
  });

  it('chef non affecté : 404, rien n’est révélé', async () => {
    connecte(2, 11);
    expect((await lire(await ouvrir())).statut).toBe(404);
    expect(stockage.lireFichier).not.toHaveBeenCalled();
  });
});
