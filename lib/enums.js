// Valeurs des colonnes ENUM, telles que dans les migrations (database/migrations/).
// MySQL enregistre une valeur hors ENUM comme une chaîne vide, sans erreur : l'API les refuse avant.
// tests/lib/enums.test.js vérifie que ces listes suivent les migrations.
import { ValidationError } from './errors/index.js';

export const ENUMS = {
  // 002_chantiers.sql
  statut_chantier: ['planifie', 'en_cours', 'en_pause', 'termine', 'annule'],
  type_photo: ['avant', 'pendant', 'apres', 'probleme', 'general'],
  statut_tache: ['a_faire', 'en_cours', 'en_attente', 'termine'],
  priorite: ['basse', 'normale', 'haute', 'urgente'],
  // 004_equipes.sql
  statut_pointage: ['present', 'absent', 'retard', 'conge'],
  // 006_budget.sql
  categorie_depense: ['materiaux', 'main_oeuvre', 'location', 'sous_traitance', 'transport', 'autre'],
  // 008_hse.sql
  type_checklist: ['quotidienne', 'ouverture', 'specifique', 'audit'],
  statut_checklist: ['en_cours', 'complete', 'non_conforme'],
  reponse_checklist: ['conforme', 'non_conforme', 'non_applicable'],
  type_incident: ['accident', 'presqu_accident', 'situation_dangereuse'],
  gravite: ['Mineur', 'Moyen', 'Grave', 'Très Grave'],
  statut_incident: ['declare', 'en_enquete', 'clos'],
  // 013_hse_stock.sql
  categorie_stock: ['epi', 'extincteur', 'signalisation', 'premier_secours', 'protection_collective', 'autre'],
  etat_stock: ['neuf', 'bon', 'usage', 'a_remplacer', 'hors_service'],
  resultat_verification: ['conforme', 'non_conforme', 'a_surveiller'],
  type_mouvement: ['entree', 'sortie', 'transfert', 'rebut'],
};

/**
 * Vérifie qu'une valeur appartient à l'ENUM `liste`, et la renvoie.
 * Absente (undefined, null, '') : acceptée sauf si `requis`, le défaut de la base s'applique.
 * `champ` : nom du champ dans le message d'erreur (par défaut, le nom de la liste).
 */
export function valeurEnum(liste, valeur, { requis = false, champ = liste } = {}) {
  if (valeur === undefined || valeur === null || valeur === '') {
    if (requis) throw new ValidationError(`${champ} est requis`);
    return valeur;
  }
  if (!ENUMS[liste].includes(valeur)) {
    throw new ValidationError(`${champ} invalide (valeurs possibles : ${ENUMS[liste].join(', ')})`);
  }
  return valeur;
}
