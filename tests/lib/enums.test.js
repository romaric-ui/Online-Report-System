import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { ENUMS, valeurEnum, STATUTS_POINTAGE_AVEC_HEURES } from '../../lib/enums.js';
import { ValidationError } from '../../lib/errors/index.js';

describe('valeurEnum', () => {
  it('accepte une valeur de l’ENUM et la renvoie', () => {
    expect(valeurEnum('gravite', 'tres_grave')).toBe('tres_grave');
    expect(valeurEnum('statut_pointage', 'conge')).toBe('conge');
  });

  it('refuse une valeur hors ENUM, casse comprise', () => {
    expect(() => valeurEnum('gravite', 'Grave')).toThrow(ValidationError);
    expect(() => valeurEnum('statut_chantier', 'archive')).toThrow(ValidationError);
  });

  it('valeur absente : acceptée sauf si requise', () => {
    expect(valeurEnum('priorite', undefined)).toBeUndefined();
    expect(valeurEnum('priorite', '')).toBe('');
    expect(() => valeurEnum('priorite', null, { requis: true })).toThrow('priorite est requis');
  });

  it('nomme le champ dans le message', () => {
    expect(() => valeurEnum('statut_incident', 'x', { champ: 'statut' })).toThrow(/^statut invalide/);
  });
});

// Une valeur ajoutée d'un seul côté serait refusée par l'API ou enregistrée vide par MySQL
describe('ENUMS suit les migrations', () => {
  const lire = (f) => readFileSync(`database/migrations/${f}`, 'utf8');
  const enumDe = (fichier, colonne, rang = 0) => {
    const trouves = [...lire(fichier).matchAll(new RegExp(`\\b${colonne}\\s+ENUM\\(([^)]*)\\)`, 'g'))];
    return trouves[rang][1].split(',').map((v) => v.trim().replace(/^'|'$/g, ''));
  };

  it.each([
    ['statut_chantier', '002_chantiers.sql', 'statut', 0],
    ['type_photo', '002_chantiers.sql', 'type_photo', 0],
    ['statut_tache', '002_chantiers.sql', 'statut', 1],
    ['priorite', '002_chantiers.sql', 'priorite', 0],
    ['statut_ouvrier', '004_equipes.sql', 'statut', 0],
    ['statut_pointage', '004_equipes.sql', 'statut', 1],
    ['categorie_materiel', '005_materiel.sql', 'categorie', 0],
    ['etat_materiel', '005_materiel.sql', 'etat', 0],
    ['categorie_depense', '006_budget.sql', 'categorie', 0],
    ['type_checklist', '008_hse.sql', 'type_checklist', 0],
    ['statut_checklist', '008_hse.sql', 'statut', 0],
    ['reponse_checklist', '008_hse.sql', 'reponse', 0],
    ['type_incident', '008_hse.sql', 'type_incident', 0],
    ['statut_incident', '008_hse.sql', 'statut', 1],
    ['categorie_document', '009_documents.sql', 'categorie', 0],
    // 018 redéfinit la colonne : c'est sa dernière définition qui compte
    ['gravite', '018_gravite_minuscules.sql', 'gravite', 0],
    ['categorie_stock', '013_hse_stock.sql', 'categorie', 0],
    ['etat_stock', '013_hse_stock.sql', 'etat', 0],
    ['resultat_verification', '013_hse_stock.sql', 'resultat', 0],
    ['type_mouvement', '013_hse_stock.sql', 'type_mouvement', 0],
    ['statut_rapport', '022_rapport_chantier.sql', 'statut', 0],
    ['action_chantier', '027_chantier_historique_pause.sql', 'action', 0],
    ['motif_pause', '027_chantier_historique_pause.sql', 'motif', 0],
  ])('%s = %s (%s)', (liste, fichier, colonne, rang) => {
    expect(ENUMS[liste]).toEqual(enumDe(fichier, colonne, rang));
  });

  it('toutes les listes sont couvertes par ce test', () => {
    expect(Object.keys(ENUMS)).toHaveLength(23);
  });

});

// Le formulaire d'incident envoyait « mineur » quand la liste disait « Mineur » : tout incident était refusé.
// Les menus des formulaires sont construits sur ces objets : leurs clés doivent être celles de l'ENUM.
describe('les listes des formulaires suivent ENUMS', () => {
  const clesDe = (fichier, constante) => {
    const source = readFileSync(`src/app/components/${fichier}`, 'utf8');
    const bloc = source.match(new RegExp(`export const ${constante} = \\{([\\s\\S]*?)\\n\\};`))[1];
    return [...bloc.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  };

  it.each([
    ['chantier/HseKit.jsx', 'TYPE_CHECKLIST', 'type_checklist'],
    ['chantier/HseKit.jsx', 'STATUT_CHECKLIST', 'statut_checklist'],
    ['chantier/HseKit.jsx', 'TYPE_INCIDENT', 'type_incident'],
    ['chantier/HseKit.jsx', 'GRAVITE', 'gravite'],
    ['chantier/HseKit.jsx', 'STATUT_INCIDENT', 'statut_incident'],
    ['ressources/FormulaireMateriel.jsx', 'CATEGORIE_LABELS', 'categorie_materiel'],
    ['ressources/FormulaireMateriel.jsx', 'ETAT_LABELS', 'etat_materiel'],
    ['ressources/FormulaireOuvrier.jsx', 'STATUT_OUVRIER', 'statut_ouvrier'],
  ])('%s › %s = %s', (fichier, constante, liste) => {
    expect(clesDe(fichier, constante).sort()).toEqual([...ENUMS[liste]].sort());
  });

  it('gravité par défaut du formulaire d’incident', () => {
    const source = readFileSync('src/app/components/chantier/FormulaireIncident.jsx', 'utf8');
    expect(ENUMS.gravite).toContain(source.match(/gravite:\s*'([^']+)'/)[1]);
  });
});

describe('STATUTS_POINTAGE_AVEC_HEURES', () => {
  it('présent et retard comptent des heures ; absent et congé non', () => {
    expect(STATUTS_POINTAGE_AVEC_HEURES).toEqual(['present', 'retard']);
    for (const statut of STATUTS_POINTAGE_AVEC_HEURES) expect(ENUMS.statut_pointage).toContain(statut);
  });
});
