import { connectDB } from '../../../../../lib/database.js';
import { successResponse, errorResponse } from '../../../../../lib/api-response.js';
import { ValidationError } from '../../../../../lib/errors/index.js';
import { validateId } from '../../../../../lib/security.js';
import { requireAdmin } from '../../../../../lib/admin.js';
import { EVENEMENTS, TYPES_ALERTE } from '../../../../../lib/evenements-securite.js';

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

const PAR_PAGE = 50;
const IP = /^[0-9a-fA-F.:]{1,45}$/;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;

function jourValide(valeur, champ) {
  if (!JOUR.test(valeur) || Number.isNaN(Date.parse(`${valeur}T00:00:00Z`))) {
    throw new ValidationError(`${champ} invalide (format AAAA-MM-JJ)`);
  }
  return valeur;
}

// Filtres lus dans l'URL, tous vérifiés : une valeur inconnue est refusée, jamais ignorée
function filtres(searchParams) {
  const conditions = [];
  const params = [];
  const type = searchParams.get('type');
  if (type) {
    if (!EVENEMENTS[type]) throw new ValidationError("Type d'événement inconnu");
    conditions.push('j.type = ?');
    params.push(type);
  }
  const niveau = searchParams.get('niveau');
  if (niveau) {
    if (niveau !== 'alerte') throw new ValidationError('Niveau inconnu');
    conditions.push('j.type IN (?)');
    params.push(TYPES_ALERTE);
  }
  const compte = searchParams.get('compte');
  if (compte) {
    const v = validateId(compte, 'Compte');
    if (!v.isValid) throw new ValidationError(v.error);
    conditions.push('(j.id_utilisateur = ? OR j.id_cible = ?)');
    params.push(v.value, v.value);
  }
  const ip = searchParams.get('ip');
  if (ip) {
    if (!IP.test(ip)) throw new ValidationError('Adresse IP invalide');
    conditions.push('j.ip = ?');
    params.push(ip);
  }
  const du = searchParams.get('du');
  if (du) {
    conditions.push('j.created_at >= ?');
    params.push(jourValide(du, 'Date de début'));
  }
  const au = searchParams.get('au');
  if (au) {
    conditions.push('j.created_at < DATE_ADD(?, INTERVAL 1 DAY)');
    params.push(jourValide(au, 'Date de fin'));
  }
  return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', params };
}

async function handleGET(request) {
  await requireAdmin();
  const { searchParams } = new URL(request.url);
  const { where, params } = filtres(searchParams);
  const page = Math.max(1, Number.parseInt(searchParams.get('page'), 10) || 1);

  const db = await connectDB();
  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM JournalSecurite j ${where}`, params);
  const [evenements] = await db.query(
    `SELECT j.id_evenement, j.type, j.id_utilisateur, j.id_entreprise, j.id_cible, j.ip, j.detail, j.created_at,
            u.prenom, u.nom, u.email,
            c.prenom AS cible_prenom, c.nom AS cible_nom, c.email AS cible_email,
            e.nom AS entreprise_nom
     FROM JournalSecurite j
     LEFT JOIN Utilisateur u ON u.id_utilisateur = j.id_utilisateur
     LEFT JOIN Utilisateur c ON c.id_utilisateur = j.id_cible
     LEFT JOIN Entreprise e ON e.id_entreprise = j.id_entreprise
     ${where}
     ORDER BY j.created_at DESC, j.id_evenement DESC
     LIMIT ? OFFSET ?`,
    [...params, PAR_PAGE, (page - 1) * PAR_PAGE]
  );

  // Chiffres clés, indépendants des filtres
  const [[stats]] = await db.query(
    `SELECT
       SUM(type IN (?) AND created_at > DATE_SUB(NOW(), INTERVAL 1 DAY)) AS alertes_24h,
       SUM(type IN (?) AND created_at > DATE_SUB(NOW(), INTERVAL 7 DAY)) AS alertes_7j,
       COUNT(DISTINCT CASE WHEN type IN (?) AND created_at > DATE_SUB(NOW(), INTERVAL 1 DAY) THEN ip END) AS ips_24h,
       SUM(type = 'alerte_envoyee' AND created_at > DATE_SUB(NOW(), INTERVAL 7 DAY)) AS emails_7j
     FROM JournalSecurite
     WHERE created_at > DATE_SUB(NOW(), INTERVAL 7 DAY)`,
    [TYPES_ALERTE, TYPES_ALERTE, TYPES_ALERTE]
  );

  return successResponse({
    evenements,
    total: Number(total),
    page,
    pages: Math.max(1, Math.ceil(Number(total) / PAR_PAGE)),
    stats: {
      alertes24h: Number(stats?.alertes_24h) || 0,
      alertes7j: Number(stats?.alertes_7j) || 0,
      ips24h: Number(stats?.ips_24h) || 0,
      emails7j: Number(stats?.emails_7j) || 0,
    },
  });
}

export const GET = apiHandler(handleGET);
