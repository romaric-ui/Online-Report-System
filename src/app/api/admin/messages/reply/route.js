import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { messageRepo } from '../../../../../../lib/repositories/message.repository.js';
import { successResponse, errorResponse } from '../../../../../../lib/api-response.js';
import { AppError, AuthorizationError, ValidationError, NotFoundError } from '../../../../../../lib/errors/index.js';
import { createNotification } from '../../../../../../lib/notifications';
import { echapperHtml, validateId } from '../../../../../../lib/security';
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
  tls: {
    rejectUnauthorized: false
  }
});

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

async function handlePOST(request) {
  const session = await getServerSession(authOptions);
  if (!session || session.user?.role !== 'admin') {
    throw new AuthorizationError('Non autorisé');
  }

  const { id_message, reponse } = await request.json();
  const idValidation = validateId(id_message, 'ID message');
  if (!idValidation.isValid) {
    throw new ValidationError(idValidation.error);
  }
  const texte = String(reponse || '').trim();
  if (!texte) {
    throw new ValidationError('La réponse est vide');
  }
  if (texte.length > 5000) {
    throw new ValidationError('La réponse ne doit pas dépasser 5 000 caractères');
  }

  // Le destinataire vient du message enregistré, jamais du navigateur
  const lignes = await messageRepo.raw(
    `SELECT m.id_message, m.id_utilisateur, m.sujet, COALESCE(u.email, m.email) AS email, u.prenom, u.nom
     FROM Message m
     LEFT JOIN Utilisateur u ON u.id_utilisateur = m.id_utilisateur
     WHERE m.id_message = ? LIMIT 1`,
    [idValidation.value]
  );
  const message = lignes[0];
  if (!message) {
    throw new NotFoundError('Message introuvable');
  }
  if (!message.email) {
    throw new ValidationError('Ce message n’a pas d’adresse email de réponse');
  }

  const e = echapperHtml;
  const nomDestinataire = [message.prenom, message.nom].filter(Boolean).join(' ');

  try {
    await transporter.sendMail({
      from: `"PROJECTRA - Support" <${process.env.EMAIL_USER}>`,
      to: message.email,
      subject: `Re: ${message.sujet || 'Votre message'} - PROJECTRA`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1C2329;">
          <div style="background: #1C2329; padding: 24px 30px; border-bottom: 4px solid #EF5B0C;">
            <h1 style="color: #ECEFF1; margin: 0; font-size: 22px; letter-spacing: 0.06em;">PROJECTRA</h1>
            <p style="color: #A7B0B8; margin: 6px 0 0; font-size: 13px;">Réponse du support</p>
          </div>
          <div style="padding: 30px; background: #F4F6F7;">
            <p style="font-size: 16px;">${nomDestinataire ? `Bonjour ${e(nomDestinataire)},` : 'Bonjour,'}</p>
            <p style="color: #5C6873; line-height: 1.6;">Nous avons bien reçu votre message. Voici notre réponse :</p>
            ${message.sujet ? `
              <p style="color: #5C6873; font-size: 13px; margin: 20px 0 6px;"><strong>Concernant :</strong> ${e(message.sujet)}</p>
            ` : ''}
            <div style="background: #FFFFFF; border: 1px solid #E3E7EA; border-left: 4px solid #EF5B0C; padding: 20px; margin: 10px 0 20px;">
              <p style="margin: 0; line-height: 1.6; white-space: pre-wrap;">${e(texte)}</p>
            </div>
            <p style="color: #5C6873; line-height: 1.6;">Pour toute autre question, répondez simplement à cet email.</p>
            <p style="margin-top: 30px;"><strong>L’équipe PROJECTRA</strong></p>
            <p style="color: #76818B; font-size: 12px; text-align: center; margin-top: 30px;">
              © ${new Date().getFullYear()} PROJECTRA
            </p>
          </div>
        </div>
      `
    });
  } catch (err) {
    console.error('Envoi de la réponse impossible:', err.message);
    throw new AppError('L’email n’a pas pu être envoyé. Le message reste à traiter.', 502, 'EMAIL_ERROR');
  }

  // Enregistré seulement après l'envoi : un échec laisse le message à traiter
  await messageRepo.reply(message.id_message, texte);

  if (message.id_utilisateur) {
    await createNotification({
      userId: message.id_utilisateur,
      type: 'message',
      titre: 'Nouvelle réponse de l\'administrateur',
      message: `L'administrateur a répondu à votre message "${message.sujet || 'Votre message'}"`,
    });
  }

  return successResponse({ message: 'Réponse envoyée avec succès' });
}

export const POST = apiHandler(handlePOST);
