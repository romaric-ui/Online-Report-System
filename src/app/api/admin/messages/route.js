import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/options';
import { messageRepo } from '../../../../../lib/repositories/message.repository.js';
import { successResponse, createdResponse, errorResponse } from '../../../../../lib/api-response.js';
import { AuthenticationError, ValidationError, RateLimitError } from '../../../../../lib/errors/index.js';
import { requireAdmin } from '../../../../../lib/admin.js';
import { rateLimitCheck, validateId } from '../../../../../lib/security.js';
import { sendMessageNotificationEmail } from '../../../../../lib/email-service.js';

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

// Valeurs de l'ENUM Message.statut
const STATUTS = ['non_lu', 'lu', 'repondu'];

// Message envoyé à l'équipe : chaque envoi prévient l'administrateur par email
const LONGUEUR_SUJET = 200;
const LONGUEUR_CONTENU = 5000;
const ENVOIS_MAX = 5;
const FENETRE_ENVOIS_MS = 10 * 60 * 1000;

function idMessage(valeur) {
  const v = validateId(valeur, 'ID message');
  if (!v.isValid) throw new ValidationError(v.error);
  return v.value;
}

async function handleGET(request) {
  await requireAdmin();
  const { searchParams } = new URL(request.url);
  const statut = STATUTS.includes(searchParams.get('statut')) ? searchParams.get('statut') : null;
  const messages = await messageRepo.findAllAvecAuteur({ statut });
  return successResponse({ messages });
}

async function handlePOST(request) {
  const session = await getServerSession(authOptions);
  // Un compte bloqué garde une session sans identité
  if (!session?.user?.id) {
    throw new AuthenticationError('Non authentifié');
  }

  const body = await request.json();
  const sujet = String(body.sujet || '').trim();
  const contenu = String(body.contenu || '').trim();
  if (!sujet || !contenu) {
    throw new ValidationError('Sujet et contenu requis');
  }
  if (sujet.length > LONGUEUR_SUJET || contenu.length > LONGUEUR_CONTENU) {
    throw new ValidationError(`Sujet limité à ${LONGUEUR_SUJET} caractères, message à ${LONGUEUR_CONTENU}`);
  }
  // Chaque message déclenche un email : envois limités par compte
  if (!(await rateLimitCheck(`message:${session.user.id}`, ENVOIS_MAX, FENETRE_ENVOIS_MS)).allowed) {
    throw new RateLimitError('Trop de messages envoyés. Réessayez dans quelques minutes.');
  }

  const message = await messageRepo.create({
    id_utilisateur: session.user.id,
    sujet,
    contenu,
    statut: 'non_lu',
  });

  const userRows = await messageRepo.raw(
    'SELECT nom, prenom, email FROM Utilisateur WHERE id_utilisateur = ?',
    [session.user.id]
  );
  const user = userRows[0];

  try {
    if (user) {
      await sendMessageNotificationEmail(
        'admin@sgtec.com',
        `${user.prenom} ${user.nom}`,
        user.email,
        sujet,
        contenu
      );
    }
  } catch (emailError) {
    console.error('⚠️ Erreur envoi email notification:', emailError);
  }

  return createdResponse({
    message: 'Message envoyé avec succès',
    id_message: message.id_message
  });
}

async function handlePUT(request) {
  await requireAdmin();
  const body = await request.json();
  const { id_message, statut } = body;

  if (!statut) {
    throw new ValidationError('Statut requis');
  }
  const id = idMessage(id_message);

  if (!STATUTS.includes(statut)) {
    throw new ValidationError('Statut invalide');
  }

  await messageRepo.raw('UPDATE Message SET statut = ? WHERE id_message = ?', [statut, id]);

  return successResponse({ message: 'Message mis à jour avec succès' });
}

async function handleDELETE(request) {
  await requireAdmin();
  const { searchParams } = new URL(request.url);
  await messageRepo.delete(idMessage(searchParams.get('id_message')));
  return successResponse({ message: 'Message supprimé avec succès' });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
export const PUT = apiHandler(handlePUT);
export const DELETE = apiHandler(handleDELETE);
