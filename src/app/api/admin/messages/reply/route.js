import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { messageRepo } from '../../../../../../lib/repositories/message.repository.js';
import { successResponse, errorResponse } from '../../../../../../lib/api-response.js';
import { AppError, AuthorizationError, ValidationError, NotFoundError } from '../../../../../../lib/errors/index.js';
import { createNotification } from '../../../../../../lib/notifications';
import { validateId } from '../../../../../../lib/security';
import { sendMessageReplyEmail } from '../../../../../../lib/email-service.js';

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

  const envoi = await sendMessageReplyEmail({
    to: message.email,
    nomDestinataire: [message.prenom, message.nom].filter(Boolean).join(' '),
    sujet: message.sujet,
    reponse: texte,
  });
  if (!envoi.success) {
    throw new AppError('L’email n’a pas pu être envoyé. Le message reste à traiter.', 502, 'EMAIL_ERROR');
  }

  // Enregistré seulement après l'envoi : un échec laisse le message à traiter
  await messageRepo.reply(message.id_message, texte, parseInt(session.user.id, 10));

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
