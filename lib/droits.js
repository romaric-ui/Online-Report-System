// Droits par rôle entreprise : seule source pour l'API (requireRole) et pour l'affichage des actions.
// Rôles : 1 = admin entreprise, 2 = chef de chantier, 3 = conducteur de travaux, 4 = ouvrier

export const DROITS = {
  // Ouvriers, matériel, équipe, invitations, paramètres, logo, abonnement
  gererEntreprise: [1],
  // Suppression d'un chantier (avec ses tâches, son budget, ses documents)
  supprimerChantier: [1],
  // Annulation d'un chantier, réouverture d'un chantier terminé ou annulé (lib/chantier-statut.js)
  annulerChantier: [1],
  // Chantier (modification, démarrage, pause, reprise, fin), tâches, lots, planning, documents, import de tâches,
  // affectation des ouvriers et du matériel au chantier, traitement HSE (incidents, checklists, stock)
  gererChantier: [1, 2],
  // Journal de chantier : nouvelle entrée du jour (météo, travaux réalisés, problèmes, décisions)
  tenirJournal: [1, 2, 3],
  // Photos du chantier : ajout, par ceux qui sont sur le terrain
  ajouterPhoto: [1, 2, 3],
  // Validation d'une photo : la verrouille, seul l'admin peut ensuite la supprimer (lib/photos.js)
  validerPhoto: [1],
  // Déclaration d'un incident de sécurité : tout membre
  declarerIncident: [1, 2, 3, 4],
  // Consultation du budget et saisie des dépenses
  suivreBudget: [1, 2, 3],
  // Budget prévisionnel et validation des dépenses
  gererBudget: [1],
  // Consultation et saisie du pointage
  pointer: [1, 2, 3],
  // Rapports de chantier : consultation, génération et soumission à validation
  redigerRapport: [1, 2, 3],
  // Validation ou rejet d'un rapport soumis : le chef sur ses chantiers seulement, jamais son propre rapport
  validerRapport: [1, 2],
  // Rapport de chantier validé dès sa soumission : l'administrateur n'a personne au-dessus de lui
  rapportValideASoumission: [1],
};

// Rôles limités aux chantiers qui leur sont affectés (table ChantierMembre) : le chef de chantier et l'ouvrier.
// L'admin et le conducteur voient tous les chantiers de l'entreprise. Contrôle : verifyChantierAcces (lib/tenant.js).
export const ROLE_CHEF = 2;
export const ROLE_OUVRIER = 4;
export const ROLES_LIMITES_AUX_CHANTIERS = [ROLE_CHEF, ROLE_OUVRIER];

export function limiteAuxChantiersAffectes(roleEntreprise) {
  return ROLES_LIMITES_AUX_CHANTIERS.includes(parseInt(roleEntreprise, 10));
}

// Libellé d'un rôle à partir de son nom dans RoleEntreprise (« chef_chantier », « Chef chantier »…)
const LIBELLES_ROLES = {
  admin: 'Administrateur',
  'chef chantier': 'Chef de chantier',
  'conducteur travaux': 'Conducteur de travaux',
  conducteur: 'Conducteur de travaux',
  ouvrier: 'Ouvrier',
};

export function libelleRole(nom) {
  const cle = String(nom || '').toLowerCase().replace(/_/g, ' ').trim();
  return LIBELLES_ROLES[cle] || nom;
}

// Données de coût (budget, dépenses, taux horaires) : réservées à suivreBudget partout où elles sortent
// (tableau de bord, fiche ouvrier, export). Modules d'export soumis à un droit ; les autres sont ouverts à tout membre.
export const DROIT_MODULE_EXPORT = {
  budget: 'suivreBudget',
  equipe: 'suivreBudget',
  pointage: 'pointer',
};

export function aLeDroit(roleEntreprise, droit) {
  const role = parseInt(roleEntreprise, 10);
  return Boolean(role) && DROITS[droit].includes(role);
}

// Retire le taux horaire d'un ouvrier (ou d'une liste) pour un rôle sans suivreBudget
export function masquerTauxHoraire(roleEntreprise, ouvriers) {
  if (aLeDroit(roleEntreprise, 'suivreBudget')) return ouvriers;
  const sans = (ouvrier) => {
    const copie = { ...ouvrier };
    delete copie.taux_horaire;
    return copie;
  };
  return Array.isArray(ouvriers) ? ouvriers.map(sans) : sans(ouvriers);
}
