// Valeurs des colonnes ENUM, telles que dans les migrations (database/migrations/, dernière définition de la colonne).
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
  statut_ouvrier: ['actif', 'inactif', 'en_conge'],
  statut_pointage: ['present', 'absent', 'retard', 'conge'],
  // 005_materiel.sql
  categorie_materiel: ['outil', 'engin', 'echafaudage', 'protection', 'mesure', 'autre'],
  etat_materiel: ['neuf', 'bon', 'usage', 'a_reparer', 'hors_service'],
  // 006_budget.sql
  categorie_depense: ['materiaux', 'main_oeuvre', 'location', 'sous_traitance', 'transport', 'autre'],
  // 008_hse.sql
  type_checklist: ['quotidienne', 'ouverture', 'specifique', 'audit'],
  statut_checklist: ['en_cours', 'complete', 'non_conforme'],
  reponse_checklist: ['conforme', 'non_conforme', 'non_applicable'],
  type_incident: ['accident', 'presqu_accident', 'situation_dangereuse'],
  statut_incident: ['declare', 'en_enquete', 'clos'],
  // 009_documents.sql
  categorie_document: ['plan', 'contrat', 'devis', 'facture', 'permis', 'pv_reception', 'rapport', 'autre'],
  // 018_gravite_minuscules.sql (remplace la liste de 008_hse.sql)
  gravite: ['mineur', 'moyen', 'grave', 'tres_grave'],
  // 013_hse_stock.sql
  categorie_stock: ['epi', 'extincteur', 'signalisation', 'premier_secours', 'protection_collective', 'autre'],
  etat_stock: ['neuf', 'bon', 'usage', 'a_remplacer', 'hors_service'],
  resultat_verification: ['conforme', 'non_conforme', 'a_surveiller'],
  type_mouvement: ['entree', 'sortie', 'transfert', 'rebut'],
  // 022_rapport_chantier.sql
  statut_rapport: ['en_attente', 'valide', 'rejete'],
  // 027_chantier_historique_pause.sql
  action_chantier: ['modification', 'demarrer', 'pause', 'reprendre', 'terminer', 'annuler', 'rouvrir'],
  motif_pause: ['intemperies', 'paiement_client', 'materiaux', 'autorisation', 'decision_client', 'autre'],
};

/**
 * Vérifie qu'une valeur appartient à l'ENUM `liste`, et la renvoie.
 * Absente (undefined, null, '') : acceptée sauf si `requis`, le défaut de la base s'applique.
 * `champ` : nom du champ dans le message d'erreur (par défaut, le nom de la liste).
 */
// Statuts de pointage qui comptent des heures de présence : absent et congé n'en ont aucune (API et page Pointage)
export const STATUTS_POINTAGE_AVEC_HEURES = ['present', 'retard'];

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
