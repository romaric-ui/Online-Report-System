// Historique d'un chantier : modifications, changements de statut et pauses (migration 027).
// Lisible par tout membre qui voit le chantier.
import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { chantierSuiviRepo } from '../../../../../../lib/repositories/chantier-suivi.repository.js';
import { apiHandler, successResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, verifyChantierAcces, parseChantierId } from '../../../../../../lib/tenant.js';
import { AuthenticationError } from '../../../../../../lib/errors/index.js';

async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  requireTenant(session);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const [historique, pauses] = await Promise.all([
    chantierSuiviRepo.historique(chantierId),
    chantierSuiviRepo.pauses(chantierId),
  ]);
  return successResponse({ historique, pauses });
}

export const GET = apiHandler(handleGET);
