import { getServerSession } from 'next-auth';
import { authOptions } from '../../../../auth/[...nextauth]/options';
import { pointageRepo } from '../../../../../../../lib/repositories/pointage.repository.js';
import { apiHandler, successResponse } from '../../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../../../lib/tenant.js';
import { DROITS } from '../../../../../../../lib/droits.js';
import { validateId } from '../../../../../../../lib/security.js';
import { AuthenticationError, NotFoundError, ValidationError } from '../../../../../../../lib/errors/index.js';

// Versions remplacées d'un pointage du chantier (qui l'avait saisi, qui l'a corrigé, quand)
async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  requireTenant(session);
  requireRole(session, DROITS.pointer);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const id = validateId(new URL(request.url).searchParams.get('id_pointage'), 'ID pointage');
  if (!id.isValid) throw new ValidationError(id.error);
  const pointage = await pointageRepo.findOneBy('id_pointage = ? AND id_chantier = ?', [id.value, chantierId]);
  if (!pointage) throw new NotFoundError('Pointage introuvable');

  return successResponse(await pointageRepo.historique(id.value));
}

export const GET = apiHandler(handleGET);
