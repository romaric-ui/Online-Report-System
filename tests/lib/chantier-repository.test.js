// Numéro de chantier propre à chaque entreprise (migration 028) : attribué dans la transaction de
// création, à partir du compteur de l'entreprise (jamais réattribué), puis cherché par entreprise.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fausseConnexion } from '../helpers/fausse-connexion.js';

const db = vi.hoisted(() => ({ connectDB: vi.fn() }));
vi.mock('../../lib/database.js', () => db);

const { chantierRepo } = await import('../../lib/repositories/chantier.repository.js');

let conn;
beforeEach(() => {
  conn = fausseConnexion([
    ['SELECT compteur_chantiers', [{ compteur_chantiers: 4 }]],
    ['INSERT INTO', { insertId: 91 }],
    ['SELECT id_chantier FROM Chantier', (_sql, [entreprise, numero]) => (entreprise === 1 && numero === 2 ? [{ id_chantier: 37 }] : [])],
  ]);
  Object.assign(conn, {
    beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn(),
  });
  db.connectDB.mockReset().mockResolvedValue({ ...conn, getConnection: vi.fn(async () => conn) });
});

describe('chantierRepo.creerNumerote', () => {
  it('incrémente le compteur de l’entreprise puis crée le chantier avec ce numéro, dans une transaction', async () => {
    const chantier = await chantierRepo.creerNumerote({ id_entreprise: 1, nom: 'Villa' });
    expect(chantier).toMatchObject({ id_chantier: 91, numero: 4, id_entreprise: 1 });
    const sql = conn.requetes.map((q) => q.sql);
    expect(sql[0]).toMatch(/^UPDATE Entreprise SET compteur_chantiers = compteur_chantiers \+ 1 WHERE id_entreprise = \?/);
    expect(conn.requetes[0].params).toEqual([1]);
    expect(sql[1]).toContain('SELECT compteur_chantiers');
    expect(sql[2]).toContain('INSERT INTO');
    expect(conn.requetes[2].params).toContain(4);
    expect(conn.commit).toHaveBeenCalled();
  });

  it('échec de la création : le compteur est annulé avec elle', async () => {
    conn.query.mockImplementation(async (sql) => {
      if (sql.includes('INSERT INTO')) throw new Error('refus');
      return sql.includes('SELECT compteur') ? [[{ compteur_chantiers: 4 }], []] : [{ affectedRows: 1 }, []];
    });
    await expect(chantierRepo.creerNumerote({ id_entreprise: 1, nom: 'Villa' })).rejects.toThrow('refus');
    expect(conn.rollback).toHaveBeenCalled();
    expect(conn.commit).not.toHaveBeenCalled();
  });
});

describe('chantierRepo.idParNumero', () => {
  it('cherche le numéro dans l’entreprise donnée seulement', async () => {
    expect(await chantierRepo.idParNumero(1, 2)).toBe(37);
    expect(await chantierRepo.idParNumero(2, 2)).toBeNull();
    expect(conn.trouver('WHERE id_entreprise = ? AND numero = ?')).toHaveLength(2);
  });
});
