// Journal des événements de sécurité (OWASP A09), table JournalSecurite (migration 020).
// Chaque événement part aussi dans les logs de l'application. Jamais de mot de passe, de code,
// de jeton ni d'email dans `detail`.
import { connectDB } from './database.js';
import { logger } from './logger.js';
import { getClientIp } from './security.js';

export const DUREE_CONSERVATION_MOIS = 12;
const DETAIL_MAX = 500;

// Types d'événements et leur niveau : « alerte » signale une tentative possible, « info » une action légitime à tracer
export const EVENEMENTS = {
  connexion_reussie: 'info',
  connexion_echouee: 'alerte',
  connexion_compte_bloque: 'alerte',
  limite_atteinte: 'alerte',
  acces_refuse: 'alerte',
  mot_de_passe_modifie: 'info',
  mot_de_passe_reinitialise: 'info',
  compte_google_lie: 'info',
  compte_bloque: 'info',
  compte_debloque: 'info',
  compte_supprime: 'info',
  compte_modifie_admin: 'info',
  compte_cree_admin: 'info',
  invitation_envoyee: 'info',
  invitation_acceptee: 'info',
  invitation_annulee: 'info',
  role_membre_modifie: 'info',
  membre_retire: 'info',
  chef_affecte: 'info',
  chef_retire: 'info',
};

const entier = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/**
 * Enregistre un événement. Ne lève jamais : un journal indisponible ne doit pas bloquer l'action.
 * `session` et `request` complètent le compte, l'entreprise et l'IP quand ils ne sont pas donnés.
 */
export async function journaliser(type, { session, request, userId, entrepriseId, cibleId, ip, detail } = {}) {
  const niveau = EVENEMENTS[type];
  if (!niveau) {
    logger.error('Journal de sécurité : type inconnu', { type });
    return;
  }
  const evenement = {
    type,
    userId: entier(userId ?? session?.user?.id),
    entrepriseId: entier(entrepriseId ?? session?.user?.entrepriseId),
    cibleId: entier(cibleId),
    ip: (ip ?? (request ? getClientIp(request.headers) : null))?.slice(0, 45) || null,
    detail: detail ? String(detail).slice(0, DETAIL_MAX) : null,
  };
  logger[niveau === 'alerte' ? 'warn' : 'info']('Sécurité', evenement);

  try {
    const db = await connectDB();
    await db.query(
      `INSERT INTO JournalSecurite (type, id_utilisateur, id_entreprise, id_cible, ip, detail)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [type, evenement.userId, evenement.entrepriseId, evenement.cibleId, evenement.ip, evenement.detail]
    );
    // Purge occasionnelle des entrées anciennes pour borner la table
    if (Math.random() < 0.01) {
      db.query(
        `DELETE FROM JournalSecurite WHERE created_at < DATE_SUB(NOW(), INTERVAL ${DUREE_CONSERVATION_MOIS} MONTH)`
      ).catch(() => {});
    }
  } catch (error) {
    logger.error('Journal de sécurité indisponible', { type, message: error.message });
  }
}
