import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import { fausseConnexion } from '../helpers/fausse-connexion.js';

const db = vi.hoisted(() => ({ connectDB: vi.fn() }));
vi.mock('../../lib/database.js', () => db);

const { rateLimitCheck, rateLimitReset } = await import('../../lib/security.js');

const CLE = 'login:chef@chantier.bj';
const hmac = (cle) => crypto.createHmac('sha256', process.env.NEXTAUTH_SECRET).update(cle).digest('hex');

function baseAvecCompteur(compteur, fin = Date.now() + 60_000) {
  const conn = fausseConnexion([['SELECT compteur', [{ compteur, fin }]]]);
  db.connectDB.mockResolvedValue(conn);
  return conn;
}

beforeEach(() => {
  db.connectDB.mockReset();
  vi.spyOn(Math, 'random').mockReturnValue(0.5); // pas de purge pendant les tests
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('rateLimitCheck', () => {
  it('autorise tant que le compteur ne dépasse pas le maximum', async () => {
    baseAvecCompteur(1);
    expect(await rateLimitCheck(CLE, 5, 60_000)).toMatchObject({ allowed: true, remainingAttempts: 4 });
    baseAvecCompteur(5);
    expect(await rateLimitCheck(CLE, 5, 60_000)).toMatchObject({ allowed: true, remainingAttempts: 0 });
  });

  it('refuse au-delà du maximum', async () => {
    baseAvecCompteur(6);
    expect(await rateLimitCheck(CLE, 5, 60_000)).toMatchObject({ allowed: false, remainingAttempts: 0 });
  });

  it('renvoie la fin de la fenêtre lue en base', async () => {
    baseAvecCompteur(1, 1_900_000_000_000);
    expect((await rateLimitCheck(CLE, 5, 60_000)).resetTime).toBe(1_900_000_000_000);
  });

  it('ne stocke que le HMAC de la clé, jamais l’email', async () => {
    const conn = baseAvecCompteur(1);
    await rateLimitCheck(CLE, 5, 60_000);
    const envoye = JSON.stringify(conn.requetes);
    expect(envoye).not.toContain('chef@chantier.bj');
    expect(conn.trouver('INSERT INTO LimiteTentative')[0].params[0]).toBe(hmac(CLE));
  });

  it('passe la fenêtre en microsecondes à MySQL', async () => {
    const conn = baseAvecCompteur(1);
    await rateLimitCheck(CLE, 5, 15 * 60_000);
    expect(conn.trouver('INSERT')[0].params.slice(1)).toEqual([900_000_000, 900_000_000]);
  });

  it('base indisponible : tentative refusée', async () => {
    db.connectDB.mockRejectedValue(new Error('ECONNREFUSED'));
    expect(await rateLimitCheck(CLE, 5, 60_000)).toMatchObject({ allowed: false, remainingAttempts: 0 });
  });

  it('requête en échec : tentative refusée', async () => {
    db.connectDB.mockResolvedValue(fausseConnexion([['INSERT', new Error('Table absente')]]));
    expect((await rateLimitCheck(CLE, 5, 60_000)).allowed).toBe(false);
  });

  it('ligne introuvable après l’insertion : tentative refusée', async () => {
    db.connectDB.mockResolvedValue(fausseConnexion([['SELECT compteur', []]]));
    expect((await rateLimitCheck(CLE, 5, 60_000)).allowed).toBe(false);
  });

  // Sans secret, la clé de secours serait la même pour tout le monde (elle est dans le code)
  it('production sans NEXTAUTH_SECRET : lève au lieu de hacher avec la clé de secours', async () => {
    baseAvecCompteur(1);
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXTAUTH_SECRET', '');
    await expect(rateLimitCheck(CLE, 5, 60_000)).rejects.toThrow('NEXTAUTH_SECRET');
    vi.unstubAllEnvs();
  });
});

describe('rateLimitReset', () => {
  it('supprime le compteur de la clé hachée', async () => {
    const conn = fausseConnexion();
    db.connectDB.mockResolvedValue(conn);
    await rateLimitReset(CLE);
    expect(conn.requetes[0]).toEqual({ sql: 'DELETE FROM LimiteTentative WHERE cle_hash = ?', params: [hmac(CLE)] });
  });

  it('ne lève pas si la base est indisponible', async () => {
    db.connectDB.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(rateLimitReset(CLE)).resolves.toBeUndefined();
  });
});
