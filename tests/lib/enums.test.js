import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { ENUMS, valeurEnum } from '../../lib/enums.js';
import { ValidationError } from '../../lib/errors/index.js';

describe('valeurEnum', () => {
  it('accepte une valeur de l’ENUM et la renvoie', () => {
    expect(valeurEnum('gravite', 'Très Grave')).toBe('Très Grave');
    expect(valeurEnum('statut_pointage', 'conge')).toBe('conge');
  });

  it('refuse une valeur hors ENUM, casse comprise', () => {
    expect(() => valeurEnum('gravite', 'grave')).toThrow(ValidationError);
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
    ['statut_pointage', '004_equipes.sql', 'statut', 1],
    ['categorie_depense', '006_budget.sql', 'categorie', 0],
    ['type_checklist', '008_hse.sql', 'type_checklist', 0],
    ['statut_checklist', '008_hse.sql', 'statut', 0],
    ['reponse_checklist', '008_hse.sql', 'reponse', 0],
    ['type_incident', '008_hse.sql', 'type_incident', 0],
    ['gravite', '008_hse.sql', 'gravite', 0],
    ['statut_incident', '008_hse.sql', 'statut', 1],
    ['categorie_stock', '013_hse_stock.sql', 'categorie', 0],
    ['etat_stock', '013_hse_stock.sql', 'etat', 0],
    ['resultat_verification', '013_hse_stock.sql', 'resultat', 0],
    ['type_mouvement', '013_hse_stock.sql', 'type_mouvement', 0],
  ])('%s = %s (%s)', (liste, fichier, colonne, rang) => {
    expect(ENUMS[liste]).toEqual(enumDe(fichier, colonne, rang));
  });

  it('toutes les listes sont couvertes par ce test', () => {
    expect(Object.keys(ENUMS)).toHaveLength(16);
  });
});
