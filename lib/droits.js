// Droits par rôle entreprise : seule source pour l'API (requireRole) et pour l'affichage des actions.
// Rôles : 1 = admin entreprise, 2 = chef de chantier, 3 = conducteur de travaux, 4 = ouvrier

export const DROITS = {
  // Ouvriers, matériel, équipe, invitations, paramètres, logo, abonnement
  gererEntreprise: [1],
  // Chantier, tâches, lots, planning, journal, documents, photos, import de tâches
  gererChantier: [1, 2],
  // Consultation du budget et saisie des dépenses
  suivreBudget: [1, 2, 3],
  // Budget prévisionnel et validation des dépenses
  gererBudget: [1],
  // Consultation et saisie du pointage
  pointer: [1, 2, 3],
};

export function aLeDroit(roleEntreprise, droit) {
  const role = parseInt(roleEntreprise, 10);
  return Boolean(role) && DROITS[droit].includes(role);
}
