// Cohérence entre le statut et l'avancement d'une tâche (constat 6.1 du guide de test). Sans dépendance
// serveur : lue par l'API (/api/chantiers/[n]/taches), l'import Excel et le formulaire de l'onglet Tâches.
//   À faire     : 0 % (pas commencée)
//   En cours    : 1 à 99 % (une tâche commencée a un avancement)
//   En attente  : 0 à 99 %
//   Terminé     : 100 % (posé automatiquement par tacheRepo)

/** Message d'erreur si l'avancement ne convient pas au statut, sinon null. */
export function erreurAvancement(statut, pourcentage) {
  if (statut === 'termine') return null; // 100 % imposé à l'enregistrement
  const p = Number(pourcentage ?? 0);
  if (!Number.isFinite(p) || p < 0 || p > 100) return 'L’avancement doit être compris entre 0 et 100 %';
  if (statut === 'a_faire' && p > 0) return 'Une tâche à faire reste à 0 % : choisissez le statut En cours';
  if (statut === 'en_cours' && p <= 0) return 'Choisissez le pourcentage d’avancement des travaux';
  if (p >= 100) return 'À 100 %, choisissez le statut Terminé';
  return null;
}
