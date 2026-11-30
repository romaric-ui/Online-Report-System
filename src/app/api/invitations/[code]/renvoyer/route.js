import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { invitationRepo } from '../../../../../../lib/repositories/invitation.repository.js';
import { successResponse, errorResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole } from '../../../../../../lib/tenant.js';
import { DROITS } from '../../../../../../lib/droits.js';
import { validateId, rateLimitCheck } from '../../../../../../lib/security.js';
import { SECURITY_CONFIG } from '../../../../../../lib/security-config.js';
import { envoyerEmailInvitation } from '../../../../../../lib/invitations.js';
import { connectDB } from '../../../../../../lib/database.js';
import { journaliser } from '../../../../../../lib/journal-securite.js';
import {
  AuthenticationError, AuthorizationError, ConflictError, RateLimitError, ValidationError,
} from '../../../../../../lib/errors/index.js';

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

// POST — renvoie l'email d'une invitation en attente (le segment [code] porte ici l'id, comme /cancel).
// L'invitation repart pour 7 jours, comme l'annonce l'email.
async function handlePOST(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererEntreprise);

  const id = validateId((await params).code, 'ID invitation');
  if (!id.isValid) throw new ValidationError(id.error);

  await invitationRepo.expire();
  const invitation = await invitationRepo.findById(id.value);
  if (parseInt(invitation.id_entreprise, 10) !== parseInt(entrepriseId, 10)) {
    throw new AuthorizationError('Non autorisé');
  }
  if (invitation.statut !== 'en_attente') {
    throw new ConflictError('Seule une invitation en attente peut être renvoyée : invitez de nouveau cette personne');
  }

  const { maxAttempts, maxAttemptsPerAccount, windowMs } = SECURITY_CONFIG.rateLimits.invitationResend;
  const parInvitation = await rateLimitCheck(`invitation-renvoi:${id.value}`, maxAttempts, windowMs);
  const parCompte = await rateLimitCheck(`invitation-renvoi-compte:${session.user.id}`, maxAttemptsPerAccount, windowMs);
  if (!parInvitation.allowed || !parCompte.allowed) {
    throw new RateLimitError('Trop de renvois pour cette invitation. Réessayez dans une heure, ou partagez le lien.');
  }

  const db = await connectDB();
  const expiration = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await db.query(
    `UPDATE InvitationEntreprise SET date_expiration = ? WHERE id_invitation = ? AND statut = 'en_attente'`,
    [expiration.slice(0, 19).replace('T', ' '), id.value]
  );

  const emailEnvoye = await envoyerEmailInvitation(db, id.value);
  await journaliser('invitation_renvoyee', {
    session, request, detail: `invitation ${id.value}${emailEnvoye ? '' : ', email non parti'}`,
  });

  return successResponse({ email_envoye: emailEnvoye, date_expiration: expiration });
}

export const POST = apiHandler(handlePOST);
