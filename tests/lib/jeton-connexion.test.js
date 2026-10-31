import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import { fausseConnexion } from '../helpers/fausse-connexion.js';

const userRepo = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock('../../lib/repositories/user.repository.js', () => ({ userRepo }));

const { creerJetonConnexion, consommerJetonConnexion, JETON_TTL_MINUTES } = await import('../../lib/jeton-connexion.js');

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function transactionAvec(conn) {
  userRepo.transaction.mockImplementation((fn) => fn(conn));
}

beforeEach(() => { userRepo.transaction.mockReset(); });

describe('creerJetonConnexion', () => {
  it('renvoie un jeton long et ne stocke que son sha256', async () => {
    const conn = fausseConnexion();
    const jeton = await creerJetonConnexion(conn, 42);

    expect(jeton).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const insertion = conn.trouver('INSERT INTO JetonConnexion')[0];
    expect(insertion.params).toEqual([42, sha256(jeton)]);
    expect(JSON.stringify(conn.requetes)).not.toContain(jeton);
    expect(insertion.sql).toContain(`INTERVAL ${JETON_TTL_MINUTES} MINUTE`);
  });

  it('purge les jetons expirés', async () => {
    const conn = fausseConnexion();
    await creerJetonConnexion(conn, 42);
    expect(conn.trouver('DELETE FROM JetonConnexion WHERE expires_at <= NOW()')).toHaveLength(1);
  });

  it('deux jetons successifs diffèrent', async () => {
    const conn = fausseConnexion();
    expect(await creerJetonConnexion(conn, 42)).not.toBe(await creerJetonConnexion(conn, 42));
  });
});

describe('consommerJetonConnexion', () => {
  const JETON = 'a'.repeat(43);

  it('jeton valide : renvoie le compte et le supprime', async () => {
    const conn = fausseConnexion([['SELECT', [{ id: 3, id_utilisateur: 42, valide: 1 }]]]);
    transactionAvec(conn);
    expect(await consommerJetonConnexion(JETON)).toBe(42);
    expect(conn.requetes[0].params).toEqual([sha256(JETON)]);
    expect(conn.trouver('DELETE FROM JetonConnexion WHERE id = ?')[0].params).toEqual([3]);
  });

  it('jeton expiré : refusé mais supprimé quand même', async () => {
    const conn = fausseConnexion([['SELECT', [{ id: 3, id_utilisateur: 42, valide: 0 }]]]);
    transactionAvec(conn);
    expect(await consommerJetonConnexion(JETON)).toBeNull();
    expect(conn.trouver('DELETE')).toHaveLength(1);
  });

  it('second usage : jeton introuvable, refusé', async () => {
    transactionAvec(fausseConnexion([['SELECT', []]]));
    expect(await consommerJetonConnexion(JETON)).toBeNull();
  });

  it('refuse sans toucher la base un jeton mal formé', async () => {
    for (const j of [undefined, null, 42, 'court', 'x'.repeat(65)]) {
      expect(await consommerJetonConnexion(j)).toBeNull();
    }
    expect(userRepo.transaction).not.toHaveBeenCalled();
  });
});
