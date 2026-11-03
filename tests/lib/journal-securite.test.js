import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fausseConnexion } from '../helpers/fausse-connexion.js';

const db = vi.hoisted(() => ({ connectDB: vi.fn() }));
const jwt = vi.hoisted(() => ({ getToken: vi.fn() }));
vi.mock('../../lib/database.js', () => db);
vi.mock('next-auth/jwt', () => jwt);

const { journaliser, EVENEMENTS } = await import('../../lib/journal-securite.js');
const { errorResponse } = await import('../../lib/api-response.js');
const { rateLimitCheck } = await import('../../lib/security.js');
const { AuthorizationError, NotFoundError, AuthenticationError } = await import('../../lib/errors/index.js');

let conn;
const ecritures = () => conn.trouver('INSERT INTO JournalSecurite');
// Colonnes : type, id_utilisateur, id_entreprise, id_cible, ip, detail
const ligne = (i = 0) => ecritures()[i]?.params;

beforeEach(() => {
  conn = fausseConnexion();
  db.connectDB.mockReset().mockResolvedValue(conn);
  jwt.getToken.mockReset().mockResolvedValue(null);
});

describe('journaliser', () => {
  it('complète compte, entreprise et IP à partir de la session et de la requête', async () => {
    const session = { user: { id: '12', entrepriseId: 1 } };
    const request = new Request('http://localhost/api/x', { headers: { 'x-forwarded-for': '1.2.3.4, 41.85.1.2' } });
    await journaliser('compte_bloque', { session, request, cibleId: 30 });
    expect(ligne()).toEqual(['compte_bloque', 12, 1, 30, '41.85.1.2', null]);
  });

  it('type inconnu : rien n’est écrit', async () => {
    await journaliser('nimporte_quoi', { userId: 1 });
    expect(ecritures()).toHaveLength(0);
  });

  it('détail tronqué à 500 caractères, identifiants invalides ignorés', async () => {
    await journaliser('acces_refuse', { userId: 'abc', cibleId: -3, detail: 'x'.repeat(800) });
    expect(ligne()[1]).toBeNull();
    expect(ligne()[3]).toBeNull();
    expect(ligne()[5]).toHaveLength(500);
  });

  it('base indisponible : l’action n’est pas bloquée', async () => {
    db.connectDB.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(journaliser('connexion_reussie', { userId: 1 })).resolves.toBeUndefined();
  });

  it('chaque type a un niveau connu', () => {
    for (const niveau of Object.values(EVENEMENTS)) expect(['info', 'alerte']).toContain(niveau);
  });
});

describe('errorResponse : accès refusés', () => {
  const requete = () => new Request('http://localhost/api/chantiers/40/taches', {
    method: 'DELETE', headers: { 'x-forwarded-for': '41.85.1.2' },
  });

  it('403 : journalisé avec le compte de la session, la route et l’IP', async () => {
    jwt.getToken.mockResolvedValue({ userId: 7, entrepriseId: 2 });
    const res = errorResponse(new AuthorizationError('Non autorisé pour ce chantier'), requete());
    expect(res.status).toBe(403);
    await vi.waitFor(() => expect(ecritures()).toHaveLength(1));
    expect(ligne()).toEqual([
      'acces_refuse', 7, 2, null, '41.85.1.2', 'DELETE /api/chantiers/40/taches : Non autorisé pour ce chantier',
    ]);
  });

  it('401 et 404 : pas d’entrée', async () => {
    errorResponse(new AuthenticationError(), requete());
    errorResponse(new NotFoundError('Introuvable'), requete());
    await new Promise((r) => setTimeout(r, 20));
    expect(ecritures()).toHaveLength(0);
  });
});

describe('rateLimitCheck : limite atteinte', () => {
  const compteur = (n) => {
    conn = fausseConnexion([['SELECT compteur', [{ compteur: n, fin: Date.now() + 60000 }]]]);
    db.connectDB.mockResolvedValue(conn);
  };

  it('premier refus journalisé, avec l’IP pour une clé par IP', async () => {
    compteur(11);
    expect((await rateLimitCheck('code-send-ip:41.85.1.2', 10, 60000)).allowed).toBe(false);
    expect(ligne()).toEqual(['limite_atteinte', null, null, null, '41.85.1.2', 'code-send-ip']);
  });

  it('clé par email : seul le préfixe est écrit, jamais l’email', async () => {
    compteur(6);
    await rateLimitCheck('login:victime@exemple.com', 5, 60000);
    expect(ligne()).toEqual(['limite_atteinte', null, null, null, null, 'login']);
    expect(JSON.stringify(conn.requetes)).not.toContain('victime');
  });

  it('refus suivants de la même fenêtre : pas de nouvelle entrée', async () => {
    compteur(7);
    await rateLimitCheck('login:victime@exemple.com', 5, 60000);
    expect(ecritures()).toHaveLength(0);
  });
});
