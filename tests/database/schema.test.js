// database/schema.sql installe la base en ligne ; les migrations font évoluer la base locale.
// Les deux doivent rester identiques, et les règles de suppression suivre les décisions de
// l'utilisateur : un compte n'est jamais supprimé, l'historique d'un chantier est conservé.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

const schema = readFileSync('database/schema.sql', 'utf8');
const migration026 = readFileSync('database/migrations/026_cles_etrangeres.sql', 'utf8');

// Tables et colonnes déclarées par schema.sql
const tables = new Map();
for (const m of schema.matchAll(/CREATE TABLE `(\w+)` \(\n([\s\S]*?)\n\) ENGINE/g)) {
  tables.set(m[1], new Set([...m[2].matchAll(/^ {2}`(\w+)` /gm)].map((c) => c[1])));
}

const lireCles = (sql) => [...sql.matchAll(
  /CONSTRAINT `(\w+)` FOREIGN KEY \(`(\w+)`\) REFERENCES `(\w+)` \(`(\w+)`\) ON DELETE (RESTRICT|CASCADE|SET NULL)/g,
)].map(([definition, nom, col, cible, colCible, regle]) => ({ definition, nom, col, cible, colCible, regle }));

// Table de chaque clé de schema.sql : celle du CREATE TABLE qui la contient
const cles = [...schema.matchAll(/CREATE TABLE `(\w+)` \(([\s\S]*?)\) ENGINE/g)]
  .flatMap(([, table, corps]) => lireCles(corps).map((k) => ({ ...k, table })));

const fichiersJs = (dossier) => readdirSync(dossier).flatMap((f) => {
  const chemin = join(dossier, f);
  if (statSync(chemin).isDirectory()) return fichiersJs(chemin);
  return /\.(js|jsx|ts|tsx|mjs)$/.test(f) ? [chemin] : [];
});

describe('schema.sql', () => {
  it('déclare toutes les tables, en InnoDB et utf8mb4', () => {
    expect(tables.size).toBe(48);
    expect(schema.match(/\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;/g)).toHaveLength(48);
  });

  // MariaDB sous Linux (Hostinger) distingue la casse des noms de tables, Windows non
  it('chaque table nommée dans le code existe avec la même casse', () => {
    const parMinuscules = new Map([...tables.keys()].map((t) => [t.toLowerCase(), t]));
    const fautes = [];
    for (const fichier of ['lib', 'src', 'scripts'].flatMap(fichiersJs)) {
      const source = readFileSync(fichier, 'utf8');
      for (const m of source.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE|TABLE)\s+`?(\w+)`?/g)) {
        const attendu = parMinuscules.get(m[1].toLowerCase());
        if (attendu && attendu !== m[1]) fautes.push(`${fichier} : ${m[1]} au lieu de ${attendu}`);
      }
    }
    expect(fautes).toEqual([]);
  });

  it('chaque clé étrangère vise une table et une colonne existantes', () => {
    expect(cles).toHaveLength(85);
    for (const k of cles) {
      expect(tables.get(k.table), k.nom).toContain(k.col);
      expect(tables.get(k.cible), k.nom).toContain(k.colCible);
    }
    expect(new Set(cles.map((k) => k.nom)).size).toBe(cles.length);
  });

  it('archivage d’un chantier : supprime_le et supprime_par', () => {
    expect(tables.get('Chantier')).toContain('supprime_le');
    expect(tables.get('Chantier')).toContain('supprime_par');
  });

  it('numéro de chantier propre à l’entreprise (migration 028), comme en local', () => {
    expect(tables.get('Chantier')).toContain('numero');
    expect(tables.get('Entreprise')).toContain('compteur_chantiers');
    expect(schema).toContain('  `numero` int unsigned NOT NULL,');
    expect(schema).toContain('  UNIQUE KEY `uk_chantier_numero` (`id_entreprise`,`numero`),');
    expect(schema).toContain("  `compteur_chantiers` int unsigned NOT NULL DEFAULT '0',");
    const migration = readFileSync('database/migrations/028_numero_chantier.sql', 'utf8');
    expect(migration).toContain('ADD UNIQUE KEY uk_chantier_numero (id_entreprise, numero)');
    expect(migration).toContain('ADD COLUMN compteur_chantiers INT UNSIGNED NOT NULL DEFAULT 0');
  });
});

describe('règles de suppression', () => {
  // Un compte n'est jamais supprimé : seules ses données techniques le suivraient
  it('aucune donnée métier n’est effacée ni détachée avec un compte', () => {
    const techniques = ['JetonConnexion', 'PasswordReset', 'otp_verification', 'Notification', 'ChantierMembre'];
    const versCompte = cles.filter((k) => k.cible === 'Utilisateur' && !techniques.includes(k.table));
    expect(versCompte).toHaveLength(30);
    expect(versCompte.filter((k) => k.regle !== 'RESTRICT').map((k) => `${k.table}.${k.col}`)).toEqual([]);
  });

  it('l’historique d’un chantier empêche de l’effacer', () => {
    const historique = ['Pointage', 'Depense', 'AffectationMateriel', 'IncidentSecurite', 'ChecklistSecurite',
      'StockSecurite', 'JournalChantier', 'PhotoChantier', 'DocumentChantier', 'RapportChantier', 'Rapport'];
    for (const table of historique) {
      expect(cles.find((k) => k.table === table && k.cible === 'Chantier')?.regle, table).toBe('RESTRICT');
    }
  });

  it('le contenu de travail d’un chantier vide part avec lui', () => {
    for (const table of ['Tache', 'Lot', 'Jalon', 'BudgetChantier', 'ChantierMembre', 'InvitationChantier', 'Conversation', 'AffectationChantier',
      'ChantierHistorique', 'ChantierPause']) {
      expect(cles.find((k) => k.table === table && k.cible === 'Chantier')?.regle, table).toBe('CASCADE');
    }
  });

  it('un ouvrier pointé ou un matériel sorti ne s’efface pas', () => {
    expect(cles.find((k) => k.table === 'Pointage' && k.col === 'id_ouvrier').regle).toBe('RESTRICT');
    expect(cles.find((k) => k.table === 'AffectationMateriel' && k.col === 'id_materiel').regle).toBe('RESTRICT');
  });
});

describe('migration 026 et schema.sql', () => {
  it('chaque clé ajoutée en local est identique à celle de schema.sql', () => {
    const ajoutees = lireCles(migration026);
    expect(ajoutees).toHaveLength(73);
    const definitions = new Set(cles.map((k) => k.definition));
    for (const k of ajoutees) expect(definitions, k.nom).toContain(k.definition);
  });

  it('migration 027 : mêmes clés que schema.sql (écrites sans accents graves)', () => {
    const avecAccents = readFileSync('database/migrations/027_chantier_historique_pause.sql', 'utf8')
      .replace(/CONSTRAINT (\w+) FOREIGN KEY \((\w+)\) REFERENCES (\w+) \((\w+)\)/g, 'CONSTRAINT `$1` FOREIGN KEY (`$2`) REFERENCES `$3` (`$4`)');
    const ajoutees = lireCles(avecAccents);
    expect(ajoutees).toHaveLength(5);
    const definitions = new Set(cles.map((k) => k.definition));
    for (const k of ajoutees) expect(definitions, k.nom).toContain(k.definition);
  });

  it('chaque clé retirée est recréée sous le même nom', () => {
    const retirees = [...migration026.matchAll(/DROP FOREIGN KEY `(\w+)`/g)].map((m) => m[1]);
    expect(retirees).toHaveLength(10);
    const ajoutees = lireCles(migration026).map((k) => k.nom);
    for (const nom of retirees) expect(ajoutees).toContain(nom);
  });
});
