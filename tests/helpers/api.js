// Outils pour appeler une route API directement (sans serveur Next).

/** Requête vers une route, avec un corps JSON facultatif. */
export function requete(methode, { corps, url = 'http://localhost/api/test' } = {}) {
  return new Request(url, {
    method: methode,
    headers: corps ? { 'Content-Type': 'application/json' } : undefined,
    body: corps ? JSON.stringify(corps) : undefined,
  });
}

/** Contexte d'une route dynamique : Next 15 passe params comme une promesse. */
export const contexte = (params) => ({ params: Promise.resolve(params) });

/** Session NextAuth d'un membre d'entreprise (rôle 1 à 4). */
export const sessionMembre = (roleEntreprise, entrepriseId = 1, id = 10) => ({
  user: { id, role: 'user', entrepriseId, roleEntreprise },
});

export const sessionAdmin = () => ({ user: { id: 1, role: 'admin' } });

/** Statut et corps JSON d'une réponse. */
export async function lire(reponse) {
  const texte = await reponse.text();
  let corps = null;
  try { corps = JSON.parse(texte); } catch { corps = texte; }
  return { statut: reponse.status, corps };
}
