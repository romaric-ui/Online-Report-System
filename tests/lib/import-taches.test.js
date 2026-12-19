// L'import Excel applique la même cohérence statut / avancement que le formulaire (constat 6.1)
import { describe, it, expect, vi } from 'vitest';
import { fausseConnexion } from '../helpers/fausse-connexion.js';

const db = vi.hoisted(() => ({ connectDB: vi.fn() }));
vi.mock('../../lib/database.js', () => db);
vi.mock('../../lib/repositories/chantier.repository.js', () => ({ chantierRepo: { updateProgression: vi.fn() } }));

const { importTaches } = await import('../../lib/import-taches-service.js');

describe('importTaches', () => {
  it('ligne « en cours » sans avancement refusée, les autres importées', async () => {
    const conn = fausseConnexion([['SELECT', []], ['INSERT INTO Tache', { insertId: 9 }]]);
    db.connectDB.mockResolvedValue(conn);
    const resultat = await importTaches(5, [
      { line: 2, data: { nom: 'Fouilles', statut: 'en_cours', pourcentage: 0 } },
      { line: 3, data: { nom: 'Coffrage', statut: 'en_cours', pourcentage: 40 } },
      { line: 4, data: { nom: 'Ferraillage', statut: 'a_faire' } },
    ]);
    expect(resultat.created).toBe(2);
    expect(resultat.errors).toEqual([{ line: 2, errors: ['Choisissez le pourcentage d’avancement des travaux'] }]);
    expect(conn.trouver('INSERT INTO Tache').map((q) => q.params[2])).toEqual(['Coffrage', 'Ferraillage']);
  });
});
