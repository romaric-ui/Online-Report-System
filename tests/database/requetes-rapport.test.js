// Le rapport de chantier demandait Depense.description, colonne qui n'existe pas : l'aperçu répondait 500
// (« Champ 'description' inconnu ») dès que la section Budget était cochée. Ce test compare chaque colonne
// lue directement dans une table par lib/rapport-chantier.js avec la structure de schema.sql.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const schema = readFileSync('database/schema.sql', 'utf8');
const colonnes = new Map();
for (const m of schema.matchAll(/CREATE TABLE `(\w+)` \(([\s\S]*?)\n\) ENGINE/g)) {
  colonnes.set(m[1], new Set([...m[2].matchAll(/^ {2}`(\w+)` /gm)].map((c) => c[1])));
}

// Requêtes simples « SELECT a, b AS c, f(x) … FROM Table WHERE … » (sans jointure ni sous-requête)
function requetesSimples(source) {
  const trouvees = [];
  for (const [, sql] of source.matchAll(/`(SELECT[\s\S]*?)`/g)) {
    const m = sql.match(/^SELECT\s+([\s\S]+?)\s+FROM\s+(\w+)(?:\s+(?:WHERE|ORDER|GROUP|LIMIT)\b|\s*$)/);
    if (!m || /\bJOIN\b|\(SELECT/i.test(sql)) continue;
    const champs = m[1].split(/,(?![^(]*\))/).map((c) => c.trim())
      .filter((c) => /^\w+(\s+AS\s+\w+)?$/i.test(c)) // colonnes nommées seulement, pas les fonctions
      .map((c) => c.split(/\s+/)[0]);
    trouvees.push({ table: m[2], champs });
  }
  return trouvees;
}

describe('requêtes du rapport de chantier', () => {
  const requetes = requetesSimples(readFileSync('lib/rapport-chantier.js', 'utf8'));

  it('les requêtes simples sont bien trouvées (dont celle des dépenses)', () => {
    expect(requetes.some((r) => r.table === 'Depense' && r.champs.includes('libelle'))).toBe(true);
  });

  it('chaque colonne lue existe dans sa table', () => {
    for (const { table, champs } of requetes) {
      expect(colonnes.has(table), `table ${table}`).toBe(true);
      for (const champ of champs) expect(colonnes.get(table).has(champ), `${table}.${champ}`).toBe(true);
    }
  });
});
