import { describe, it, expect, vi, beforeEach } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { requete, contexte, sessionAdmin, sessionMembre, lire } from '../helpers/api.js';
import { fausseConnexion } from '../helpers/fausse-connexion.js';
import { NotFoundError } from '../../lib/errors/index.js';

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const limite = vi.hoisted(() => ({ rateLimitCheck: vi.fn() }));
const repos = vi.hoisted(() => ({}));
const journal = vi.hoisted(() => ({ journaliser: vi.fn() }));
vi.mock('next-auth', () => auth);
vi.mock('../../lib/journal-securite.js', () => journal);
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/security.js', async (original) => ({ ...(await original()), ...limite }));
vi.mock('../../lib/email-service.js', () => ({
  sendMessageNotificationEmail: vi.fn(async () => ({ success: true })),
  adresseAdministration: () => 'admin@sgtec.com',
  sendReportDecisionEmail: vi.fn(async () => ({ success: true })),
}));
vi.mock('../../lib/repositories/user.repository.js', () => {
  repos.userRepo = {
    findById: vi.fn(), findByEmail: vi.fn(), update: vi.fn(), raw: vi.fn(),
    blockUser: vi.fn(), unblockUser: vi.fn(), transaction: vi.fn(), findAllWithRole: vi.fn(), count: vi.fn(),
  };
  return { userRepo: repos.userRepo };
});
vi.mock('../../lib/repositories/message.repository.js', () => {
  repos.messageRepo = { create: vi.fn(), raw: vi.fn(), delete: vi.fn(), findAllAvecAuteur: vi.fn(), count: vi.fn() };
  return { messageRepo: repos.messageRepo };
});
vi.mock('../../lib/repositories/notification.repository.js', () => {
  repos.notifRepo = { raw: vi.fn() };
  return { notifRepo: repos.notifRepo };
});

const utilisateur = await import('../../src/app/api/admin/users/[id]/route.js');
const utilisateurs = await import('../../src/app/api/admin/users/route.js');
const messages = await import('../../src/app/api/admin/messages/route.js');
const tableauDeBord = await import('../../src/app/api/admin/dashboard/route.js');
const notifications = await import('../../src/app/api/admin/notifications/route.js');

// Comptes : 1 = admin connecté, 2 = autre admin plateforme, 30 = seul admin de l'entreprise 4,
// 31 = admin de l'entreprise 5 (qui en a un autre), 40 = utilisateur simple
const COMPTES = {
  1: { id_utilisateur: 1, id_role: 1 },
  2: { id_utilisateur: 2, id_role: 1 },
  30: { id_utilisateur: 30, id_role: 2, id_entreprise: 4, id_role_entreprise: 1 },
  31: { id_utilisateur: 31, id_role: 2, id_entreprise: 5, id_role_entreprise: 1 },
  40: { id_utilisateur: 40, id_role: 2, id_entreprise: null },
};

let trans;
beforeEach(() => {
  auth.getServerSession.mockReset().mockResolvedValue(sessionAdmin());
  limite.rateLimitCheck.mockReset().mockResolvedValue({ allowed: true });
  journal.journaliser.mockReset();
  for (const r of Object.values(repos)) for (const f of Object.values(r)) f.mockReset();
  repos.userRepo.findById.mockImplementation(async (id) => {
    if (!COMPTES[id]) throw new NotFoundError('Utilisateur introuvable');
    return { ...COMPTES[id] };
  });
  // Autres admins actifs de l'entreprise : aucun pour la 4, un pour la 5
  repos.userRepo.raw.mockImplementation(async (sql, [entreprise]) => (
    sql.includes('COUNT(*) AS autres') ? [{ autres: entreprise === 5 ? 1 : 0 }] : []
  ));
  trans = fausseConnexion();
  repos.userRepo.transaction.mockImplementation(async (fn) => fn(trans));
  repos.messageRepo.create.mockResolvedValue({ id_message: 9 });
  repos.messageRepo.raw.mockResolvedValue([{ nom: 'Agbo', prenom: 'Koffi', email: 'koffi@chantier.bj' }]);
  repos.notifRepo.raw.mockResolvedValue([{ count: 0 }]);
});

describe('Accès au back-office', () => {
  it('401 sans session ou avec la session vidée d’un compte bloqué, 403 pour un admin d’entreprise', async () => {
    const appel = () => notifications.GET(requete('GET'));
    auth.getServerSession.mockResolvedValue(null);
    expect((await lire(await appel())).statut).toBe(401);
    auth.getServerSession.mockResolvedValue({ user: {}, blocked: true });
    expect((await lire(await appel())).statut).toBe(401);
    auth.getServerSession.mockResolvedValue(sessionMembre(1));
    expect((await lire(await appel())).statut).toBe(403);
    auth.getServerSession.mockResolvedValue(sessionAdmin());
    expect((await lire(await appel())).statut).toBe(200);
  });
});

describe('Blocage', () => {
  const bloquer = (id, action = 'block') => utilisateur.PUT(requete('PUT', { corps: { action } }), contexte({ id: String(id) }));

  it('refusé pour son propre compte et pour un autre administrateur', async () => {
    expect((await lire(await bloquer(1))).statut).toBe(400);
    expect((await lire(await bloquer(2))).statut).toBe(403);
    expect(repos.userRepo.blockUser).not.toHaveBeenCalled();
    // La tentative sur un autre admin est tracée comme accès refusé, pas comme blocage
    await vi.waitFor(() => expect(journal.journaliser).toHaveBeenCalledWith('acces_refuse', expect.anything()));
    expect(journal.journaliser).not.toHaveBeenCalledWith('compte_bloque', expect.anything());
  });

  it('possible pour le seul admin d’une entreprise (réversible), et déblocage', async () => {
    expect((await lire(await bloquer(30))).statut).toBe(200);
    expect(repos.userRepo.blockUser).toHaveBeenCalledWith(30);
    expect(journal.journaliser).toHaveBeenCalledWith('compte_bloque', expect.objectContaining({ cibleId: 30 }));
    expect((await lire(await bloquer(30, 'unblock'))).statut).toBe(200);
    expect(journal.journaliser).toHaveBeenCalledWith('compte_debloque', expect.objectContaining({ cibleId: 30 }));
    expect((await lire(await bloquer(99))).statut).toBe(404);
  });
});

describe('Suppression', () => {
  const supprimer = (id) => utilisateur.DELETE(requete('DELETE'), contexte({ id: String(id) }));

  it('refusée pour un autre administrateur et pour le seul admin d’une entreprise', async () => {
    expect((await lire(await supprimer(2))).statut).toBe(403);
    expect((await lire(await supprimer(30))).statut).toBe(409);
    expect(repos.userRepo.transaction).not.toHaveBeenCalled();
  });

  it('compte et rapports supprimés dans la même transaction', async () => {
    expect((await lire(await supprimer(31))).statut).toBe(200);
    expect(trans.requetes.map((q) => q.sql)).toEqual([
      'DELETE FROM Rapport WHERE id_utilisateur = ?',
      'DELETE FROM Utilisateur WHERE id_utilisateur = ?',
    ]);
    expect((await lire(await supprimer(40))).statut).toBe(200);
  });
});

describe('Modification d’un compte', () => {
  const modifier = (corps) => utilisateurs.PUT(requete('PUT', { corps }));

  // Changer l'email d'un autre admin puis demander « mot de passe oublié » donnait son compte
  it('email d’un autre administrateur : 403', async () => {
    expect((await lire(await modifier({ id: 2, email: 'pirate@exemple.bj' }))).statut).toBe(403);
    expect(repos.userRepo.update).not.toHaveBeenCalled();
  });

  it('son propre compte ou un utilisateur : modifiés', async () => {
    expect((await lire(await modifier({ id: 1, nom: 'Adékou' }))).statut).toBe(200);
    expect((await lire(await modifier({ id: 40, email: 'nouveau@chantier.bj' }))).statut).toBe(200);
    expect(repos.userRepo.update).toHaveBeenLastCalledWith(40, { email: 'nouveau@chantier.bj' });
  });
});

describe('Messages', () => {
  const envoyer = (corps) => messages.POST(requete('POST', { corps }));

  it('session d’un compte bloqué : 401, rien n’est enregistré', async () => {
    auth.getServerSession.mockResolvedValue({ user: {}, blocked: true });
    expect((await lire(await envoyer({ sujet: 'Facture', contenu: 'Bonjour' }))).statut).toBe(401);
    expect(repos.messageRepo.create).not.toHaveBeenCalled();
  });

  it('message trop long : 400 ; au-delà de la limite d’envois : 429', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(2));
    expect((await lire(await envoyer({ sujet: 'x'.repeat(201), contenu: 'Bonjour' }))).statut).toBe(400);
    limite.rateLimitCheck.mockResolvedValue({ allowed: false });
    expect((await lire(await envoyer({ sujet: 'Facture', contenu: 'Bonjour' }))).statut).toBe(429);
    expect(limite.rateLimitCheck).toHaveBeenCalledWith('message:10', 5, 600000);
    expect(repos.messageRepo.create).not.toHaveBeenCalled();
  });

  it('envoi : sujet et contenu nettoyés', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(2));
    expect((await lire(await envoyer({ sujet: '  Facture  ', contenu: ' Bonjour ' }))).statut).toBe(201);
    expect(repos.messageRepo.create).toHaveBeenCalledWith(expect.objectContaining({ sujet: 'Facture', contenu: 'Bonjour', id_utilisateur: 10 }));
  });

  it('statut ou suppression : identifiant invalide refusé', async () => {
    expect((await lire(await messages.PUT(requete('PUT', { corps: { id_message: '1 OR 1=1', statut: 'lu' } })))).statut).toBe(400);
    expect((await lire(await messages.DELETE(requete('DELETE', { url: 'http://localhost/x?id_message=abc' })))).statut).toBe(400);
    expect(repos.messageRepo.raw).not.toHaveBeenCalled();
    expect(repos.messageRepo.delete).not.toHaveBeenCalled();
  });
});

// Les rapports appartiennent aux entreprises (validés par un chef affecté ou leur admin) :
// le back-office n'en valide ni n'en lit aucun.
describe('Rapports hors du back-office', () => {
  it('plus de route /api/admin/reports ni de page /admin/reports', () => {
    expect(existsSync('src/app/api/admin/reports')).toBe(false);
    expect(existsSync('src/app/admin/reports')).toBe(false);
  });

  it('tableau de bord et notifications ne lisent aucun rapport', async () => {
    repos.userRepo.count.mockResolvedValue(3);
    repos.messageRepo.count.mockResolvedValue(1);
    const { statut, corps } = await lire(await tableauDeBord.GET(requete('GET')));
    expect(statut).toBe(200);
    expect(corps.data.reports).toBeUndefined();
    expect((await lire(await notifications.GET(requete('GET')))).statut).toBe(200);
    const sql = [...repos.userRepo.raw.mock.calls, ...repos.notifRepo.raw.mock.calls].map(([s]) => s).join('\n');
    expect(sql).not.toMatch(/\bRapport\b/);
  });

  it('aucune route du back-office n’importe le dépôt des rapports', () => {
    const fichiers = (dossier) => readdirSync(dossier, { withFileTypes: true }).flatMap((e) => (
      e.isDirectory() ? fichiers(`${dossier}/${e.name}`) : [`${dossier}/${e.name}`]
    ));
    const fautifs = fichiers('src/app/api/admin').filter((f) => readFileSync(f, 'utf8').includes('report.repository'));
    expect(fautifs).toEqual([]);
  });
});
