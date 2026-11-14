import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requete, contexte, sessionMembre, lire } from '../helpers/api.js';
import { fausseConnexion } from '../helpers/fausse-connexion.js';

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const db = vi.hoisted(() => ({ connectDB: vi.fn() }));
const limite = vi.hoisted(() => ({ rateLimitCheck: vi.fn() }));
const repos = vi.hoisted(() => ({}));
vi.mock('next-auth', () => auth);
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/database.js', () => db);
vi.mock('../../lib/security.js', async (original) => ({ ...(await original()), ...limite }));
vi.mock('../../lib/repositories/invitation.repository.js', () => {
  repos.invitationRepo = { expire: vi.fn(), findByCode: vi.fn(), transaction: vi.fn() };
  return { invitationRepo: repos.invitationRepo };
});

const invitation = await import('../../src/app/api/invitations/[code]/route.js');
const profil = await import('../../src/app/api/profil/route.js');

const INVITATION = {
  id_invitation: 7, id_entreprise: 1, role_attribue: 3, email: 'akossiwa@chantier.bj',
  // Expiration relative : une date fixe rendrait le test faux une fois dépassée
  statut: 'en_attente', date_expiration: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
};

// conn : lectures hors transaction ; trans : requêtes de la transaction
let conn;
let trans;
let compte;
let invitationConsommable;
beforeEach(() => {
  auth.getServerSession.mockReset();
  limite.rateLimitCheck.mockReset().mockResolvedValue({ allowed: true });
  compte = { id_utilisateur: 10, email: 'akossiwa@chantier.bj', id_entreprise: null };
  invitationConsommable = true;
  conn = fausseConnexion([
    ['FROM Utilisateur WHERE id_utilisateur', () => [compte]],
    ['SELECT id_utilisateur FROM Utilisateur WHERE email', []],
    ['SELECT mot_de_passe', [{ mot_de_passe: '$2a$12$invalideinvalideinvalideinvalideinvalideinvalideinvalid' }]],
  ]);
  db.connectDB.mockResolvedValue(conn);
  trans = fausseConnexion([
    ['UPDATE InvitationEntreprise', () => ({ affectedRows: invitationConsommable ? 1 : 0 })],
  ]);
  repos.invitationRepo.expire.mockReset();
  repos.invitationRepo.findByCode.mockReset().mockResolvedValue({ ...INVITATION });
  repos.invitationRepo.transaction.mockReset().mockImplementation(async (fn) => fn(trans));
});

describe('Acceptation d’une invitation', () => {
  const accepter = (corps) => invitation.POST(requete('POST', { corps }), contexte({ code: 'a1b2c3' }));
  const NOUVEAU = { nom: 'Mensah', prenom: 'Akossiwa', email: 'akossiwa@chantier.bj', mot_de_passe: 'Chantier!2026x' };

  it('compte connecté sans entreprise : rattaché, invitation consommée dans la même transaction', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(undefined, null, 10));
    expect((await lire(await accepter({ compte_existant: true }))).statut).toBe(200);
    expect(trans.trouver('UPDATE InvitationEntreprise')[0].params).toEqual([7]);
    expect(trans.trouver('UPDATE Utilisateur')[0].params).toEqual([1, 3, 10]);
  });

  it('compte déjà membre d’une autre entreprise : 409, rien n’est modifié', async () => {
    compte.id_entreprise = 2;
    auth.getServerSession.mockResolvedValue(sessionMembre(1, 2, 10));
    const { statut, corps } = await lire(await accepter({ compte_existant: true }));
    expect(statut).toBe(409);
    expect(JSON.stringify(corps)).toMatch(/appartient déjà à une entreprise/);
    expect(repos.invitationRepo.transaction).not.toHaveBeenCalled();
  });

  it('compte déjà membre de cette entreprise : 409', async () => {
    compte.id_entreprise = 1;
    auth.getServerSession.mockResolvedValue(sessionMembre(4, 1, 10));
    expect((await lire(await accepter({ compte_existant: true }))).statut).toBe(409);
  });

  it('invitation déjà consommée par un envoi simultané : 409, aucun compte créé', async () => {
    invitationConsommable = false;
    expect((await lire(await accepter(NOUVEAU))).statut).toBe(409);
    expect(trans.trouver('INSERT INTO Utilisateur')).toHaveLength(0);
  });

  it('nouveau compte : créé avec le rôle de l’invitation ; 400 si l’email diffère', async () => {
    expect((await lire(await accepter(NOUVEAU))).statut).toBe(200);
    const [insertion] = trans.trouver('INSERT INTO Utilisateur');
    expect(insertion.params.slice(4)).toEqual([1, 3]);
    expect((await lire(await accepter({ ...NOUVEAU, email: 'autre@chantier.bj' }))).statut).toBe(400);
  });
});

describe('Profil', () => {
  const enregistrer = (corps) => profil.PUT(requete('PUT', { corps }));

  it('membre non admin : 403 s’il envoie des champs de l’entreprise, rien n’est écrit', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(2, 1, 10));
    expect((await lire(await enregistrer({ prenom: 'Koffi', nom: 'Agbo', entreprise_nom: 'Rachat SARL' }))).statut).toBe(403);
    expect(conn.trouver('UPDATE')).toHaveLength(0);
  });

  it('seuls les champs envoyés changent', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(2, 1, 10));
    expect((await lire(await enregistrer({ telephone: '+229 97 00 00 00' }))).statut).toBe(200);
    const [maj] = conn.trouver('UPDATE Utilisateur');
    expect(maj.sql).toMatch(/SET telephone = \? WHERE id_utilisateur = \?/);
    expect(maj.params).toEqual(['+229 97 00 00 00', 10]);
  });

  it('400 pour un nom vidé ; admin : entreprise mise à jour, nom d’entreprise requis', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(1, 1, 10));
    expect((await lire(await enregistrer({ nom: '  ' }))).statut).toBe(400);
    expect((await lire(await enregistrer({ entreprise_nom: '' }))).statut).toBe(400);
    expect((await lire(await enregistrer({ entreprise_nom: 'BTP Atlantique', entreprise_pays: 'Bénin' }))).statut).toBe(200);
    const [maj] = conn.trouver('UPDATE Entreprise');
    expect(maj.params).toEqual(['BTP Atlantique', 'Bénin', 1]);
  });

  it('changement de mot de passe : 429 au-delà de la limite, sans vérifier le mot de passe', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(2, 1, 10));
    limite.rateLimitCheck.mockResolvedValue({ allowed: false });
    const res = await enregistrer({ changerMotDePasse: true, ancien_mot_de_passe: 'x', nouveau_mot_de_passe: 'Chantier!2026x' });
    expect(res.status).toBe(429);
    expect(limite.rateLimitCheck).toHaveBeenCalledWith('profil-mdp:10', expect.any(Number), expect.any(Number));
    expect(conn.trouver('SELECT mot_de_passe')).toHaveLength(0);
  });
});
