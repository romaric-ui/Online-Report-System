import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/options';
import { reportRepo } from '../../../../../lib/repositories/report.repository.js';
import { successResponse, errorResponse } from '../../../../../lib/api-response.js';
import { AuthenticationError, AuthorizationError, ValidationError, NotFoundError } from '../../../../../lib/errors/index.js';
import { echapperHtml } from '../../../../../lib/security';
import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD,
  },
  // Un serveur SMTP muet ne doit pas bloquer l'administrateur plus de quelques secondes
  connectionTimeout: 15000,
  greetingTimeout: 15000,
  socketTimeout: 15000,
});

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

  let emailEnvoye = false;
  try {
    const info = rapportInfo[0];
    const e = (v) => echapperHtml(v);
    const valide = statut === 'valide';
    const couleur = valide ? '#1E7B45' : '#B42318';

    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: info.email,
      subject: `Rapport ${info.numero_rapport || ''} ${valide ? 'validé' : 'rejeté'} - PROJECTRA`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1C2329;">
          <div style="background: #1C2329; padding: 24px 30px; border-bottom: 4px solid #EF5B0C;">
            <h1 style="color: #ECEFF1; margin: 0; font-size: 22px; letter-spacing: 0.06em;">PROJECTRA</h1>
          </div>
          <div style="padding: 30px; background: #F4F6F7;">
            <p style="font-size: 16px;">Bonjour ${e(info.prenom)} ${e(info.nom)},</p>
            <div style="background: #FFFFFF; padding: 20px; border: 1px solid #E3E7EA; border-left: 4px solid ${couleur}; margin: 20px 0;">
              <h2 style="color: ${couleur}; margin-top: 0; font-size: 18px;">Rapport ${valide ? 'validé' : 'rejeté'}</h2>
              <p style="color: #5C6873; margin: 10px 0;"><strong>Chantier :</strong> ${e(info.nom_chantier)}</p>
              <p style="color: #5C6873; margin: 10px 0;"><strong>N° de rapport :</strong> ${e(info.numero_rapport)}</p>
              ${commentaire_admin ? `
                <div style="background: #F4F6F7; padding: 15px; margin-top: 15px;">
                  <p style="margin: 0;"><strong>Commentaire de l’administrateur :</strong></p>
                  <p style="color: #5C6873; margin: 10px 0 0 0; white-space: pre-wrap;">${e(commentaire_admin)}</p>
                </div>
              ` : ''}
            </div>
            <div style="text-align: center; margin-top: 30px;">
              <a href="${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/dashboard" style="background: #FF7426; color: #0B0F13; padding: 12px 30px; text-decoration: none; border-radius: 999px; display: inline-block; font-weight: bold;">
                Voir mes rapports
              </a>
            </div>
            <p style="color: #76818B; font-size: 12px; text-align: center; margin-top: 30px;">
              Ceci est un email automatique, merci de ne pas y répondre.
            </p>
          </div>
        </div>
      `,
    });
    emailEnvoye = true;
  } catch (emailError) {
    console.error('⚠️ Erreur envoi email:', emailError);
  }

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
