import { vi } from 'vitest';

/**
 * Connexion mysql2 simulée : enregistre chaque requête et répond selon `reponses`,
 * une liste de [motif, résultat] lue dans l'ordre (premier motif trouvé dans le SQL).
 * Le résultat peut être une fonction (sql, params) => résultat.
 */
export function fausseConnexion(reponses = []) {
  const requetes = [];
  const query = vi.fn(async (sql, params = []) => {
    requetes.push({ sql, params });
    for (const [motif, resultat] of reponses) {
      if (motif instanceof RegExp ? motif.test(sql) : sql.includes(motif)) {
        const r = typeof resultat === 'function' ? resultat(sql, params) : resultat;
        if (r instanceof Error) throw r;
        return [r, []];
      }
    }
    return [{ affectedRows: 1 }, []];
  });
  return {
    query,
    execute: query,
    requetes,
    /** Requêtes dont le SQL contient `motif`. */
    trouver: (motif) => requetes.filter((q) => q.sql.includes(motif)),
    /** Mêmes requêtes, sans l'écriture du journal de sécurité (« rien n'est écrit » hors journal). */
    metier: (motif = '') => requetes.filter((q) => !q.sql.includes('JournalSecurite') && q.sql.includes(motif)),
  };
}
