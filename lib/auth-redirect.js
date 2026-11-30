// Page d'arrivée après connexion, selon le profil de la session.
// Seule source de vérité : utilisée par l'accueil, la fenêtre de connexion
// et la vérification d'email.
export function homeUrlFor(user) {
  if (user?.role === 'admin') return '/admin/dashboard';
  if (user?.roleEntreprise === 1) return '/dashboard-projet';
  return '/dashboard';
}

// Retour demandé après connexion (?suite=…) : seulement vers une page d'invitation.
// Liste fermée : une adresse quelconque permettrait de renvoyer vers un autre site après la connexion.
const RETOUR_AUTORISE = /^\/invitation\/[0-9a-f]{32}$/;

export function pageDeRetour(valeur) {
  return typeof valeur === 'string' && RETOUR_AUTORISE.test(valeur) ? valeur : null;
}

/** Adresse de la fenêtre de connexion qui ramène ensuite sur la page d'invitation. */
export function connexionPuisRetour(page) {
  return `/?login=true&suite=${encodeURIComponent(page)}`;
}
