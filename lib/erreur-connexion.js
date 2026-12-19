// Connexion bloquée par la limite de tentatives (constat 3.4 du guide de test) : le temps d'attente restant
// voyage dans le code d'erreur de NextAuth (« RATE_LIMITED:840 », en secondes), puis s'affiche en direct dans
// la fenêtre de connexion et sur /admin-login. Sans dépendance serveur.

/** Code d'erreur levé par authorize() quand la limite est atteinte. */
export function codeLimiteAtteinte(secondes) {
  return `RATE_LIMITED:${Math.max(1, Math.ceil(Number(secondes) || 0))}`;
}

/** { code, secondes } à partir de result.error (secondes null si absentes ou illisibles). */
export function lireErreurConnexion(erreur) {
  const [code, valeur] = String(erreur ?? '').split(':');
  const secondes = /^\d+$/.test(valeur ?? '') ? parseInt(valeur, 10) : null;
  return { code, secondes: secondes > 0 ? secondes : null };
}

/** Message affiché pendant le blocage. */
export function messageAttente(secondes) {
  if (!secondes) return 'Trop de tentatives. Réessayez dans quelques minutes.';
  if (secondes < 60) return `Trop de tentatives. Réessayez dans ${secondes} seconde${secondes > 1 ? 's' : ''}.`;
  const minutes = Math.ceil(secondes / 60);
  return `Trop de tentatives. Réessayez dans ${minutes} minute${minutes > 1 ? 's' : ''}.`;
}
