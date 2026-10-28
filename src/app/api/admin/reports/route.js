import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/options';
import { reportRepo } from '../../../../../lib/repositories/report.repository.js';
import { successResponse, errorResponse } from '../../../../../lib/api-response.js';
import { AuthenticationError, AuthorizationError, ValidationError, NotFoundError } from '../../../../../lib/errors/index.js';
import { sendReportDecisionEmail } from '../../../../../lib/email-service.js';

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

function requireAdmin(session) {
  if (!session) {
    throw new AuthenticationError('Non authentifié');
  }
  if (session.user.role !== 'admin') {
    throw new AuthorizationError('Accès refusé: rôle admin requis');
  }
}

async function handleGET(request) {
  const session = await getServerSession(authOptions);
  requireAdmin(session);

  const { searchParams } = new URL(request.url);
  const statut = searchParams.get('statut');

  let query = `
    SELECT
      r.id_rapport, r.numero_affaire, r.numero_rapport, r.nom_chantier, r.adresse_chantier,
      r.date_visite, r.phase, r.objectifs_limites, r.deroulement, r.conclusion, r.statut,
      r.commentaire_admin, r.date_validation, r.date_creation,
      u.nom as createur_nom,
      u.prenom as createur_prenom,
      u.email as createur_email,
      v.nom as validateur_nom,
      v.prenom as validateur_prenom
    FROM Rapport r
    JOIN Utilisateur u ON r.id_utilisateur = u.id_utilisateur
    LEFT JOIN Utilisateur v ON r.id_validateur = v.id_utilisateur
  `;
  const params = [];

  if (statut) {
    query += ' WHERE r.statut = ?';
    params.push(statut);
  }

  query += `
    ORDER BY 
      CASE 
        WHEN r.statut = 'en_attente' OR r.statut IS NULL THEN 0
        ELSE 1
      END,
      r.date_creation DESC`;

  const reports = await reportRepo.raw(query, params);
  return successResponse({ reports });
}

async function handlePUT(request) {
  const session = await getServerSession(authOptions);
  requireAdmin(session);

  const body = await request.json();
  const { id_rapport, statut, commentaire_admin } = body;

  if (statut === 'rejete' && !String(commentaire_admin || '').trim()) {
    throw new ValidationError('Un commentaire est requis pour rejeter un rapport');
  }

  if (!id_rapport || !statut) {
    throw new ValidationError('ID rapport et statut requis');
  }

  if (!['valide', 'rejete'].includes(statut)) {
    throw new ValidationError('Statut invalide (valide ou rejete)');
  }

  const rapportInfo = await reportRepo.raw(
    `SELECT 
      r.nom_chantier,
      r.numero_rapport,
      u.email,
      u.nom,
      u.prenom
    FROM Rapport r
    JOIN Utilisateur u ON r.id_utilisateur = u.id_utilisateur
    WHERE r.id_rapport = ?`,
    [id_rapport]
  );

  if (!rapportInfo.length) {
    throw new NotFoundError('Rapport non trouvé');
  }

  if (statut === 'valide') {
    await reportRepo.validate(id_rapport, session.user.id, commentaire_admin || null);
  } else {
    await reportRepo.reject(id_rapport, session.user.id, commentaire_admin || null);
  }

  // La décision est enregistrée même si l'email échoue ; la page le signale
  const info = rapportInfo[0];
  const envoi = await sendReportDecisionEmail({
    to: info.email,
    nomDestinataire: [info.prenom, info.nom].filter(Boolean).join(' '),
    nomChantier: info.nom_chantier,
    numeroRapport: info.numero_rapport,
    valide: statut === 'valide',
    commentaire: commentaire_admin,
  });
  const emailEnvoye = envoi.success;

  return successResponse({ message: `Rapport ${statut} avec succès`, emailSent: emailEnvoye });
}

async function handleDELETE(request) {
  const session = await getServerSession(authOptions);
  requireAdmin(session);

  const { searchParams } = new URL(request.url);
  const id_rapport = searchParams.get('id');
  if (!id_rapport) {
    throw new ValidationError('ID rapport manquant');
  }

  await reportRepo.delete(id_rapport);
  return successResponse({ message: 'Rapport supprimé avec succès' });
}

export const GET = apiHandler(handleGET);
export const PUT = apiHandler(handlePUT);
export const DELETE = apiHandler(handleDELETE);
