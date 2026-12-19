import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { requete, lire } from '../helpers/api.js';

const repos = vi.hoisted(() => ({}));
const limite = vi.hoisted(() => ({ rateLimitCheck: vi.fn(), rateLimitReset: vi.fn() }));
const jwt = vi.hoisted(() => ({ getToken: vi.fn() }));
// bcrypt simulé : rapide, et on voit contre quel hash chaque essai est comparé
const bcrypt = vi.hoisted(() => ({
  compare: vi.fn(async (mdp, hash) => mdp === 'Bon!2026mdp' && hash === 'hash-du-compte'),
  hash: vi.fn(async () => 'hash-neuf'),
}));
vi.mock('bcryptjs', () => ({ default: bcrypt, ...bcrypt }));
vi.mock('next-auth/jwt', () => jwt);
vi.mock('../../lib/security.js', async (original) => ({ ...(await original()), ...limite }));
vi.mock('../../lib/jeton-connexion.js', () => ({ consommerJetonConnexion: vi.fn() }));
vi.mock('../../lib/repositories/user.repository.js', () => {
  repos.userRepo = {
    findByEmail: vi.fn(), findOneBy: vi.fn(), raw: vi.fn(), createGoogleUser: vi.fn(),
    updateLastLogin: vi.fn(), transaction: vi.fn(),
  };
  return { userRepo: repos.userRepo };
});
vi.mock('../../lib/database.js', () => {
  repos.db = { query: vi.fn(), execute: vi.fn() };
  return { connectDB: vi.fn(async () => repos.db) };
});
vi.mock('../../lib/auth-codes.js', () => ({ issueVerificationCode: vi.fn(async () => ({ success: true })) }));

const { authOptions, empreinteMotDePasse } = await import('../../src/app/api/auth/[...nextauth]/options.js');
const { middleware } = await import('../../src/middleware.js');
const inscription = await import('../../src/app/api/inscription/route.js');
const register = await import('../../src/app/api/auth/register/route.js');

const COMPTE = {
  id_utilisateur: 10, nom: 'Agbo', prenom: 'Koffi', email: 'koffi@chantier.bj', mot_de_passe: 'hash-du-compte',
  id_role: 2, id_entreprise: 1, id_role_entreprise: 2, statut: 'actif', email_verifie: 1, provider: 'credentials',
};

beforeEach(() => {
  for (const f of Object.values(repos.userRepo)) f.mockReset();
  repos.userRepo.findByEmail.mockResolvedValue({ ...COMPTE });
  repos.userRepo.findOneBy.mockResolvedValue({ ...COMPTE });
  limite.rateLimitCheck.mockReset().mockResolvedValue({ allowed: true });
  bcrypt.compare.mockClear();
  jwt.getToken.mockReset();
});

describe('Connexion par identifiants', () => {
  const authorize = (password, email = 'Koffi@Chantier.bj') =>
    authOptions.providers[0].options.authorize({ email, password }, { headers: {} });

  it('bon mot de passe : connecté', async () => {
    expect(await authorize('Bon!2026mdp')).toMatchObject({ id: '10', email: 'koffi@chantier.bj' });
  });

  it('email inconnu ou compte sans mot de passe : un essai factice est fait quand même', async () => {
    repos.userRepo.findByEmail.mockResolvedValueOnce(null);
    expect(await authorize('Bon!2026mdp')).toBeNull();
    repos.userRepo.findByEmail.mockResolvedValueOnce({ ...COMPTE, mot_de_passe: null, provider: 'google' });
    expect(await authorize('Bon!2026mdp')).toBeNull();
    expect(bcrypt.compare).toHaveBeenCalledTimes(2);
    for (const [, hash] of bcrypt.compare.mock.calls) expect(hash).toMatch(/^\$2b\$12\$/);
  });

  it('statut révélé seulement avec le bon mot de passe', async () => {
    repos.userRepo.findByEmail.mockResolvedValue({ ...COMPTE, statut: 'bloque' });
    expect(await authorize('mauvais')).toBeNull();
    await expect(authorize('Bon!2026mdp')).rejects.toThrow('ACCOUNT_BLOCKED');
    repos.userRepo.findByEmail.mockResolvedValue({ ...COMPTE, email_verifie: 0 });
    await expect(authorize('Bon!2026mdp')).rejects.toThrow('EMAIL_NOT_VERIFIED');
  });

  it('limite atteinte : refus sans même chercher le compte', async () => {
    limite.rateLimitCheck.mockResolvedValue({ allowed: false });
    await expect(authorize('Bon!2026mdp')).rejects.toThrow('RATE_LIMITED');
    expect(repos.userRepo.findByEmail).not.toHaveBeenCalled();
  });

  it('limite atteinte : le temps restant part avec le refus (constat 3.4), la plus longue des limites atteintes', async () => {
    const maintenant = Date.now();
    limite.rateLimitCheck
      .mockResolvedValueOnce({ allowed: false, resetTime: maintenant + 12 * 60 * 1000 }) // par email
      .mockResolvedValueOnce({ allowed: true, resetTime: maintenant + 14 * 60 * 1000 }); // par IP, non atteinte
    const erreur = await authorize('Bon!2026mdp').catch((e) => e);
    const [code, secondes] = erreur.message.split(':');
    expect(code).toBe('RATE_LIMITED');
    expect(Number(secondes)).toBeGreaterThan(11 * 60);
    expect(Number(secondes)).toBeLessThanOrEqual(12 * 60);
  });

  it('limite atteinte : attente jamais annoncée au-delà de 15 minutes', async () => {
    limite.rateLimitCheck.mockResolvedValue({ allowed: false, resetTime: Date.now() + 2 * 60 * 60 * 1000 });
    const erreur = await authorize('Bon!2026mdp').catch((e) => e);
    expect(erreur.message).toBe('RATE_LIMITED:900');
  });
});

describe('Connexion Google', () => {
  const signIn = (profil = {}) => authOptions.callbacks.signIn({
    user: { id: 'google-sub-1', email: 'koffi@chantier.bj' },
    account: { provider: 'google' },
    profile: { email: 'koffi@chantier.bj', email_verified: true, ...profil },
  });
  const liaison = () => repos.userRepo.raw.mock.calls.find(([sql]) => sql.includes('UPDATE Utilisateur'));

  // Inscription au nom d'un autre : sans ce correctif, le mot de passe de l'intrus restait valable
  it('compte jamais vérifié : son mot de passe est effacé à la liaison', async () => {
    repos.userRepo.findByEmail.mockResolvedValue({ ...COMPTE, email_verifie: 0, provider_id: null });
    expect(await signIn()).toBe(true);
    expect(liaison()[0]).toMatch(/mot_de_passe = NULL/);
    expect(liaison()[1]).toEqual(['google-sub-1', 'google', 10]);
  });

  it('compte vérifié : lié, mot de passe conservé', async () => {
    repos.userRepo.findByEmail.mockResolvedValue({ ...COMPTE, provider_id: null });
    expect(await signIn()).toBe(true);
    expect(liaison()[0]).not.toMatch(/mot_de_passe/);
  });

  it('adresse non confirmée par Google, compte admin ou bloqué : refusés', async () => {
    expect(await signIn({ email_verified: false })).toBe(false);
    // Champ absent du profil = adresse non confirmée : refusé aussi
    expect(await signIn({ email_verified: undefined })).toBe(false);
    expect(repos.userRepo.findByEmail).not.toHaveBeenCalled();
    repos.userRepo.findByEmail.mockResolvedValue({ ...COMPTE, id_role: 1 });
    expect(await signIn()).toBe(false);
    repos.userRepo.findByEmail.mockResolvedValue({ ...COMPTE, statut: 'bloque' });
    expect(await signIn()).toBe('/?error=ACCOUNT_BLOCKED');
  });
});

describe('Révocation des sessions', () => {
  const { jwt: rappelJwt, session: rappelSession } = authOptions.callbacks;
  const connexion = () => rappelJwt({ token: {}, user: { email: COMPTE.email } });
  const relecture = (token) => rappelJwt({ token: { ...token, refreshedAt: 0 } });

  it('mot de passe inchangé : session conservée', async () => {
    const token = await relecture(await connexion());
    expect(token.revoked).toBe(false);
    const session = await rappelSession({ session: { user: {}, expires: 'x' }, token });
    expect(session.user.id).toBe(10);
  });

  it('mot de passe changé depuis la connexion : session révoquée, sans identité', async () => {
    const token = await connexion();
    repos.userRepo.findOneBy.mockResolvedValue({ ...COMPTE, mot_de_passe: 'hash-neuf' });
    const relu = await relecture(token);
    expect(relu.revoked).toBe(true);
    expect(await rappelSession({ session: { user: {}, expires: 'x' }, token: relu }))
      .toEqual({ expires: 'x', user: {}, revoked: true });
    // Elle le reste aux relectures suivantes
    expect((await relecture(relu)).revoked).toBe(true);
  });

  it('jeton émis avant l’empreinte : elle est posée sans déconnecter', async () => {
    const token = await relecture({ userId: 10 });
    expect(token.revoked).toBeUndefined();
    expect(token.empreinte).toBe(empreinteMotDePasse('hash-du-compte'));
  });
});

describe('Middleware', () => {
  const page = (chemin) => middleware(new NextRequest(`http://localhost${chemin}`));
  const cible = (res) => res.headers.get('location');

  it('session révoquée : déconnexion avec le motif PASSWORD_CHANGED', async () => {
    jwt.getToken.mockResolvedValue({ userId: 10, entrepriseId: 1, revoked: true });
    const res = await page('/chantiers');
    expect(cible(res)).toBe('http://localhost/?error=PASSWORD_CHANGED');
    expect(res.headers.get('set-cookie')).toMatch(/next-auth\.session-token=;/);
  });

  it('un point dans le chemin ne suffit plus à passer sans contrôle', async () => {
    jwt.getToken.mockResolvedValue(null);
    expect(cible(await page('/admin/utilisateurs.json'))).toBe('http://localhost/admin-login');
    expect(cible(await page('/chantiers/5/export.v2'))).toBe('http://localhost/');
    expect(cible(await page('/logo_projectra.png'))).toBeNull();
  });

  it('back-office réservé aux admins ; compte particulier limité à ses pages', async () => {
    jwt.getToken.mockResolvedValue({ userId: 10, role: 'user', entrepriseId: 1 });
    expect(cible(await page('/admin/utilisateurs'))).toBe('http://localhost/');
    jwt.getToken.mockResolvedValue({ userId: 11, role: 'user', entrepriseId: null });
    expect(cible(await page('/chantiers'))).toBe('http://localhost/upgrade');
    expect(cible(await page('/dashboard'))).toBeNull();
  });

  it('Paramètres : administrateur de l’entreprise seul ; chef, conducteur et ouvrier renvoyés ; particulier admis', async () => {
    for (const roleEntreprise of [2, 3, 4]) {
      jwt.getToken.mockResolvedValue({ userId: 10, role: 'user', entrepriseId: 1, roleEntreprise });
      expect(cible(await page('/parametres')), `rôle ${roleEntreprise}`).toBe('http://localhost/dashboard-projet');
    }
    jwt.getToken.mockResolvedValue({ userId: 10, role: 'user', entrepriseId: 1, roleEntreprise: 1 });
    expect(cible(await page('/parametres'))).toBeNull();
    jwt.getToken.mockResolvedValue({ userId: 11, role: 'user', entrepriseId: null, roleEntreprise: null });
    expect(cible(await page('/parametres'))).toBeNull();
  });
});

describe('Middleware : en-têtes de sécurité', () => {
  const page = (chemin, entetes) => middleware(new NextRequest(`http://localhost${chemin}`, { headers: entetes }));
  const nonceDe = (csp) => csp?.match(/'nonce-([^']+)'/)?.[1];
  afterEach(() => { vi.unstubAllEnvs(); });

  it('page : CSP à nonce, différent à chaque requête et transmis à Next et au layout', async () => {
    jwt.getToken.mockResolvedValue({ userId: 10, entrepriseId: 1 });
    const res = await page('/chantiers');
    const csp = res.headers.get('content-security-policy');
    expect(csp.split('; ').find((d) => d.startsWith('script-src'))).not.toContain('unsafe-inline');
    expect(nonceDe(csp)).toBeTruthy();
    expect(res.headers.get('x-middleware-request-x-nonce')).toBe(nonceDe(csp));
    expect(nonceDe((await page('/chantiers')).headers.get('content-security-policy'))).not.toBe(nonceDe(csp));
  });

  it('redirection : en-têtes posés aussi', async () => {
    jwt.getToken.mockResolvedValue(null);
    const res = await page('/chantiers');
    expect(res.headers.get('location')).toBe('http://localhost/');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });

  it('API : nosniff et pas de cache, sauf les fichiers qui gèrent leur cache', async () => {
    const api = await page('/api/chantiers');
    expect(api.headers.get('x-content-type-options')).toBe('nosniff');
    expect(api.headers.get('cache-control')).toBe('no-store');
    expect(api.headers.get('content-security-policy')).toBeNull();
    expect((await page('/api/fichiers/chantiers/5/photos/a.jpg')).headers.get('cache-control')).toBeNull();
  });

  it('production : HSTS, et une requête arrivée en HTTP est redirigée vers HTTPS', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const res = await middleware(new NextRequest('http://localhost:3000/chantiers?x=1', {
      headers: { 'x-forwarded-proto': 'http', host: 'projectra.com' },
    }));
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('https://projectra.com/chantiers?x=1');
    expect(res.headers.get('strict-transport-security')).toBe('max-age=63072000; includeSubDomains');
    jwt.getToken.mockResolvedValue({ userId: 10, entrepriseId: 1 });
    expect((await page('/chantiers')).headers.get('strict-transport-security')).toContain('max-age=');
  });

  it('développement : pas de HSTS (localhost reste en HTTP)', async () => {
    jwt.getToken.mockResolvedValue({ userId: 10, entrepriseId: 1 });
    expect((await page('/chantiers')).headers.get('strict-transport-security')).toBeNull();
  });
});

describe('Inscriptions simultanées avec le même email', () => {
  const doublon = Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' });

  it('entreprise : 409 au lieu d’une erreur serveur', async () => {
    repos.userRepo.findByEmail.mockResolvedValue(null);
    repos.userRepo.raw.mockResolvedValue([]);
    repos.userRepo.transaction.mockRejectedValue(doublon);
    const res = await inscription.POST(requete('POST', { corps: {
      entreprise: { nom: 'BTP Atlantique' },
      admin: { nom: 'Agbo', prenom: 'Koffi', email: 'koffi@chantier.bj', mot_de_passe: 'Chantier!2026x' },
    } }));
    expect((await lire(res)).statut).toBe(409);
  });

  it('particulier : 409 au lieu d’une erreur serveur', async () => {
    repos.db.execute.mockReset()
      .mockResolvedValueOnce([[]])
      .mockRejectedValueOnce(doublon);
    const res = await register.POST(requete('POST', { corps: {
      nom: 'Agbo', prenom: 'Koffi', email: 'koffi@chantier.bj', password: 'Chantier!2026x',
    } }));
    expect((await lire(res)).statut).toBe(409);
  });
});
