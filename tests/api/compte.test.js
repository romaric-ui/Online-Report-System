import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requete, contexte, sessionMembre, lire } from '../helpers/api.js';
import { fausseConnexion } from '../helpers/fausse-connexion.js';

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const db = vi.hoisted(() => ({ connectDB: vi.fn() }));
const limite = vi.hoisted(() => ({ rateLimitCheck: vi.fn() }));
const repos = vi.hoisted(() => ({}));
const email = vi.hoisted(() => ({ sendInvitationEmail: vi.fn() }));
vi.mock('next-auth', () => auth);
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/database.js', () => db);
vi.mock('../../lib/security.js', async (original) => ({ ...(await original()), ...limite }));
vi.mock('../../lib/email-service.js', async (original) => ({ ...(await original()), ...email }));
vi.mock('../../lib/plan-guard.js', () => ({ checkPlanLimit: vi.fn(async () => {}) }));
vi.mock('../../lib/repositories/invitation.repository.js', () => {
  repos.invitationRepo = {
    expire: vi.fn(), findByCode: vi.fn(), findById: vi.fn(), transaction: vi.fn(),
    create: vi.fn(), findByEmail: vi.fn(), findByEntreprise: vi.fn(), nomsChantiers: vi.fn(),
  };
  return { invitationRepo: repos.invitationRepo };
});

const invitation = await import('../../src/app/api/invitations/[code]/route.js');
const invitations = await import('../../src/app/api/invitations/route.js');
const renvoi = await import('../../src/app/api/invitations/[code]/renvoyer/route.js');
const profil = await import('../../src/app/api/profil/route.js');

// Chantiers par entreprise (helpers/chantiers.js) : 5 et 8 à l'entreprise 1, 6 à l'entreprise 2
const CHANTIERS = { 5: { id: 1, nom: 'Villa R+2' }, 8: { id: 1, nom: 'Entrepôt' }, 6: { id: 2, nom: 'Immeuble voisin' } };
const chantiersDe = (_sql, [entreprise, ids]) => ids
  .filter((id) => CHANTIERS[id]?.id === entreprise)
  .map((id) => ({ id_chantier: id, nom: CHANTIERS[id].nom }))
  .sort((a, b) => a.nom.localeCompare(b.nom)); // ORDER BY nom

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
    // Email d'invitation (lib/invitations.js)
    ['FROM InvitationEntreprise i', [{
      email: 'koffi@chantier.bj', code_invitation: 'c'.repeat(32), entreprise_nom: 'BTP Atlantique',
      role_nom: 'chef_chantier', role_description: 'Chef de chantier', invitant_prenom: 'Awa', invitant_nom: 'Dossou',
    }]],
    ['FROM InvitationChantier ic', [{ nom: 'Entrepôt' }, { nom: 'Villa R+2' }]],
    ['FROM Utilisateur WHERE id_utilisateur', () => [compte]],
    ['SELECT id_utilisateur FROM Utilisateur WHERE email', []],
    ['SELECT mot_de_passe', [{ mot_de_passe: '$2a$12$invalideinvalideinvalideinvalideinvalideinvalideinvalid' }]],
    ['FROM RoleEntreprise', (_sql, [id]) => [{ nom: id === 2 ? 'chef_chantier' : 'conducteur_travaux', description: 'Rôle' }]],
    ['FROM Chantier WHERE id_entreprise', chantiersDe],
  ]);
  db.connectDB.mockResolvedValue(conn);
  trans = fausseConnexion([
    ['UPDATE InvitationEntreprise', () => ({ affectedRows: invitationConsommable ? 1 : 0 })],
    ['INSERT INTO Utilisateur', { affectedRows: 1, insertId: 42 }],
    ['INSERT IGNORE INTO ChantierMembre', { affectedRows: 2 }],
  ]);
  repos.invitationRepo.expire.mockReset();
  repos.invitationRepo.findByCode.mockReset().mockResolvedValue({ ...INVITATION });
  repos.invitationRepo.transaction.mockReset().mockImplementation(async (fn) => fn(trans));
  repos.invitationRepo.create.mockReset().mockImplementation(async (data) => ({ id_invitation: 12, ...data }));
  repos.invitationRepo.findByEmail.mockReset().mockResolvedValue(null);
  repos.invitationRepo.findByEntreprise.mockReset();
  repos.invitationRepo.nomsChantiers.mockReset().mockResolvedValue([]);
  repos.invitationRepo.findById.mockReset().mockResolvedValue({ id_invitation: 12, id_entreprise: 1, statut: 'en_attente' });
  email.sendInvitationEmail.mockReset().mockResolvedValue({ success: true });
});

describe('POST /api/invitations', () => {
  const inviter = (corps) => invitations.POST(requete('POST', { corps }));
  const CHEF = { email: 'Koffi@Chantier.bj', id_role_entreprise: 2 };

  it('401 sans session ; 403 hors admin de l’entreprise, rien n’est créé', async () => {
    auth.getServerSession.mockResolvedValue(null);
    expect((await lire(await inviter(CHEF))).statut).toBe(401);
    for (const role of [2, 3, 4]) {
      auth.getServerSession.mockResolvedValue(sessionMembre(role, 1, 10));
      expect((await lire(await inviter(CHEF))).statut, `rôle ${role}`).toBe(403);
    }
    expect(repos.invitationRepo.transaction).not.toHaveBeenCalled();
  });

  it('chef invité avec ses chantiers : invitation et chantiers écrits dans la même transaction', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(1, 1, 10));
    const { statut, corps } = await lire(await inviter({ ...CHEF, chantiers: [5, '8', 5] }));
    expect(statut).toBe(201);
    expect(repos.invitationRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'koffi@chantier.bj', role_attribue: 2, id_entreprise: 1 }), trans);
    // Doublon retiré, identifiants convertis
    expect(trans.trouver('INSERT INTO InvitationChantier')[0].params).toEqual([[[12, 8], [12, 5]]]);
    expect(corps.data).toMatchObject({ email_envoye: true, chantiers: ['Entrepôt', 'Villa R+2'] });
    expect(corps.data.code_invitation).toBeUndefined();
    // L'email est construit à partir de l'invitation enregistrée
    expect(conn.trouver('FROM InvitationEntreprise i')[0].params).toEqual([12]);
    expect(email.sendInvitationEmail.mock.calls[0][5]).toEqual(['Entrepôt', 'Villa R+2']);
  });

  it('adresse email invalide : 400, rien n’est créé (le compte sera créé avec cette adresse)', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(1, 1, 10));
    for (const adresse of ['', 'koffi', 'koffi@', 'koffi chantier@bj.com', 42]) {
      expect((await lire(await inviter({ ...CHEF, email: adresse }))).statut, String(adresse)).toBe(400);
    }
    expect(repos.invitationRepo.transaction).not.toHaveBeenCalled();
  });

  it('chantier d’une autre entreprise, inconnu ou identifiant invalide : 400, rien n’est créé', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(1, 1, 10));
    for (const chantiers of [[5, 6], [999], ['5 OR 1=1'], [0], 'tous']) {
      expect((await lire(await inviter({ ...CHEF, chantiers }))).statut, JSON.stringify(chantiers)).toBe(400);
    }
    expect(repos.invitationRepo.transaction).not.toHaveBeenCalled();
    expect(email.sendInvitationEmail).not.toHaveBeenCalled();
  });

  it('chantiers refusés pour un rôle qui voit déjà tous les chantiers', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(1, 1, 10));
    expect((await lire(await inviter({ ...CHEF, id_role_entreprise: 3, chantiers: [5] }))).statut).toBe(400);
    expect((await lire(await inviter({ ...CHEF, id_role_entreprise: 3, chantiers: [] }))).statut).toBe(201);
    expect(trans.trouver('InvitationChantier')).toHaveLength(0);
  });

  it('email non parti : invitation créée quand même, l’admin est prévenu (email_envoye false)', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(1, 1, 10));
    email.sendInvitationEmail.mockResolvedValue({ success: false });
    const { statut, corps } = await lire(await inviter(CHEF));
    expect(statut).toBe(201);
    expect(corps.data.email_envoye).toBe(false);
    expect(corps.data.lien_invitation).toMatch(/\/invitation\/[0-9a-f]{32}$/);
  });
});

describe('POST /api/invitations/[id]/renvoyer', () => {
  const renvoyer = (id = '12') => renvoi.POST(requete('POST'), contexte({ code: id }));

  it('401 sans session ; 403 hors admin ; 403 pour l’invitation d’une autre entreprise', async () => {
    auth.getServerSession.mockResolvedValue(null);
    expect((await lire(await renvoyer())).statut).toBe(401);
    auth.getServerSession.mockResolvedValue(sessionMembre(2, 1, 10));
    expect((await lire(await renvoyer())).statut).toBe(403);
    auth.getServerSession.mockResolvedValue(sessionMembre(1, 1, 10));
    repos.invitationRepo.findById.mockResolvedValue({ id_invitation: 12, id_entreprise: 2, statut: 'en_attente' });
    expect((await lire(await renvoyer())).statut).toBe(403);
    expect(email.sendInvitationEmail).not.toHaveBeenCalled();
  });

  it('identifiant invalide 400 ; invitation acceptée, annulée ou expirée 409', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(1, 1, 10));
    expect((await lire(await renvoyer('12abc'))).statut).toBe(400);
    for (const statut of ['acceptee', 'annulee', 'expiree']) {
      repos.invitationRepo.findById.mockResolvedValue({ id_invitation: 12, id_entreprise: 1, statut });
      expect((await lire(await renvoyer())).statut, statut).toBe(409);
    }
    expect(email.sendInvitationEmail).not.toHaveBeenCalled();
  });

  it('renvoie l’email, limité par invitation et par compte, et prolonge l’invitation de 7 jours', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(1, 1, 10));
    const { statut, corps } = await lire(await renvoyer());
    expect(statut).toBe(200);
    expect(corps.data.email_envoye).toBe(true);
    expect(email.sendInvitationEmail).toHaveBeenCalledWith(
      'koffi@chantier.bj', 'BTP Atlantique', 'Chef de chantier', expect.stringMatching(/\/invitation\/c{32}$/),
      'Awa Dossou', ['Entrepôt', 'Villa R+2']);
    const cles = limite.rateLimitCheck.mock.calls.map(([cle]) => cle);
    expect(cles).toEqual(['invitation-renvoi:12', 'invitation-renvoi-compte:10']);
    const [prolongation] = conn.trouver('SET date_expiration');
    expect(prolongation.params[1]).toBe(12);
    expect(new Date(`${prolongation.params[0]}Z`).getTime() - Date.now()).toBeGreaterThan(6.9 * 24 * 3600 * 1000);
  });

  it('au-delà de la limite : 429, aucun email', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(1, 1, 10));
    limite.rateLimitCheck.mockResolvedValue({ allowed: false });
    expect((await lire(await renvoyer())).statut).toBe(429);
    expect(email.sendInvitationEmail).not.toHaveBeenCalled();
  });

  it('email non parti : réponse email_envoye false', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(1, 1, 10));
    email.sendInvitationEmail.mockResolvedValue({ success: false });
    expect((await lire(await renvoyer())).corps.data.email_envoye).toBe(false);
  });
});

describe('GET /api/invitations', () => {
  it('lien disponible pour une invitation en attente seulement, jamais le code brut', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(1, 1, 10));
    repos.invitationRepo.findByEntreprise.mockResolvedValue([
      { id_invitation: 1, statut: 'en_attente', code_invitation: 'abc123' },
      { id_invitation: 2, statut: 'acceptee', code_invitation: 'def456' },
    ]);
    const { statut, corps } = await lire(await invitations.GET(requete('GET')));
    expect(statut).toBe(200);
    expect(corps.data[0].lien_invitation).toMatch(/\/invitation\/abc123$/);
    expect(corps.data[1].lien_invitation).toBeNull();
    expect(JSON.stringify(corps.data)).not.toContain('def456');
  });

  it('403 hors admin', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(2, 1, 10));
    expect((await lire(await invitations.GET(requete('GET')))).statut).toBe(403);
  });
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
    // Conducteur : il voit déjà tous les chantiers, aucune affectation
    expect(trans.trouver('ChantierMembre')).toHaveLength(0);
    expect((await lire(await accepter({ ...NOUVEAU, email: 'autre@chantier.bj' }))).statut).toBe(400);
  });

  it('chef de chantier : ses chantiers lui sont affectés dans la même transaction, dans son entreprise', async () => {
    repos.invitationRepo.findByCode.mockResolvedValue({ ...INVITATION, role_attribue: 2, invite_par: 3 });
    expect((await lire(await accepter(NOUVEAU))).statut).toBe(200);
    const [affectation] = trans.trouver('INSERT IGNORE INTO ChantierMembre');
    expect(affectation.sql).toContain('c.id_entreprise = ?');
    expect(affectation.params).toEqual([42, 3, 1, 7]);
  });

  it('chef de chantier avec un compte existant : affecté sous son propre identifiant', async () => {
    repos.invitationRepo.findByCode.mockResolvedValue({ ...INVITATION, role_attribue: 2, invite_par: 3 });
    auth.getServerSession.mockResolvedValue(sessionMembre(undefined, null, 10));
    expect((await lire(await accepter({ compte_existant: true }))).statut).toBe(200);
    expect(trans.trouver('INSERT IGNORE INTO ChantierMembre')[0].params).toEqual([10, 3, 1, 7]);
  });

  it('invitation déjà consommée : aucune affectation de chantier', async () => {
    repos.invitationRepo.findByCode.mockResolvedValue({ ...INVITATION, role_attribue: 2, invite_par: 3 });
    invitationConsommable = false;
    expect((await lire(await accepter(NOUVEAU))).statut).toBe(409);
    expect(trans.trouver('ChantierMembre')).toHaveLength(0);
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
