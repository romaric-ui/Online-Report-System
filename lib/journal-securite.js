// Journal des événements de sécurité (OWASP A09), table JournalSecurite (migration 020).
// Chaque événement part aussi dans les logs de l'application. Jamais de mot de passe, de code,
// de jeton ni d'email dans `detail`. Types et seuils : lib/evenements-securite.js.
import { connectDB } from './database.js';
import { logger } from './logger.js';
import { getClientIp } from './security.js';
import { sendSecurityAlertEmail, adresseAdministration } from './email-service.js';
import { EVENEMENTS, TYPES_ALERTE, ALERTE } from './evenements-securite.js';

export { EVENEMENTS };
export const DUREE_CONSERVATION_MOIS = 12;
const DETAIL_MAX = 500;

// « unknown » (getClientIp sans proxy ni en-tête) n'est pas une adresse : tous ces visiteurs
// seraient comptés ensemble pour les alertes
const ipConnue = (ip) => (ip && ip !== 'unknown' ? String(ip).slice(0, 45) : null);

const entier = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/**
 * Enregistre un événement. Ne lève jamais : un journal indisponible ne doit pas bloquer l'action.
 * `session` et `request` complètent le compte, l'entreprise et l'IP quand ils ne sont pas donnés.
 */
export async function journaliser(type, { session, request, userId, entrepriseId, cibleId, ip, detail } = {}) {
  const definition = EVENEMENTS[type];
  if (!definition) {
    logger.error('Journal de sécurité : type inconnu', { type });
    return;
  }
  const evenement = {
    type,
    userId: entier(userId ?? session?.user?.id),
    entrepriseId: entier(entrepriseId ?? session?.user?.entrepriseId),
    cibleId: entier(cibleId),
    ip: ipConnue(ip ?? (request ? getClientIp(request.headers) : null)),
    detail: detail ? String(detail).slice(0, DETAIL_MAX) : null,
  };
  logger[definition.niveau === 'alerte' ? 'warn' : 'info']('Sécurité', evenement);

  try {
    const db = await connectDB();
    await inserer(db, evenement);
    if (definition.niveau === 'alerte') await verifierAlerte(db, evenement);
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

function inserer(db, { type, userId, entrepriseId, cibleId, ip, detail }) {
  return db.query(
    `INSERT INTO JournalSecurite (type, id_utilisateur, id_entreprise, id_cible, ip, detail)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [type, userId ?? null, entrepriseId ?? null, cibleId ?? null, ip ?? null, detail ?? null]
  );
}

/**
 * Trop d'événements « alerte » de la même IP (ou du même compte quand l'IP manque) en peu de temps :
 * un email à l'administration, puis silence pour cette source. L'envoi est noté dans le journal
 * (alerte_envoyee) avant de partir, et ne fait pas attendre la requête.
 */
async function verifierAlerte(db, { ip, userId }) {
  const [colonne, valeur] = ip ? ['ip', ip] : ['id_utilisateur', userId];
  if (!valeur) return;

  // `colonne` est l'un des deux noms fixés ci-dessus, jamais une valeur reçue
  const [lignes] = await db.query(
    `SELECT COUNT(*) AS nombre FROM JournalSecurite
     WHERE ${colonne} = ? AND type IN (?) AND created_at > DATE_SUB(NOW(3), INTERVAL ? MINUTE)`,
    [valeur, TYPES_ALERTE, ALERTE.fenetreMinutes]
  );
  const nombre = Number(lignes?.[0]?.nombre) || 0;
  if (nombre < ALERTE.seuil) return;

  const [deja] = await db.query(
    `SELECT 1 FROM JournalSecurite
     WHERE ${colonne} = ? AND type = 'alerte_envoyee' AND created_at > DATE_SUB(NOW(3), INTERVAL ? MINUTE)
     LIMIT 1`,
    [valeur, ALERTE.silenceMinutes]
  );
  if (!Array.isArray(deja) || deja.length) return;

  const source = ip ? `IP ${ip}` : `compte n° ${userId}`;
  await inserer(db, {
    type: 'alerte_envoyee', userId: ip ? null : userId, ip,
    detail: `${nombre} événements en ${ALERTE.fenetreMinutes} min (${source})`,
  });
  sendSecurityAlertEmail({
    to: adresseAdministration(), source, nombre, minutes: ALERTE.fenetreMinutes,
  }).then((r) => {
    if (!r?.success) logger.error('Alerte de sécurité non envoyée', { source, erreur: r?.error });
  }).catch(() => {});
}
