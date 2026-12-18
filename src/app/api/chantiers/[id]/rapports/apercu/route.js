import { getServerSession } from 'next-auth';
import { authOptions } from '../../../../auth/[...nextauth]/options';
import { apiHandler, successResponse } from '../../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../../../lib/tenant.js';
import { DROITS } from '../../../../../../../lib/droits.js';
import { donneesRapport, lirePeriode, lireSections } from '../../../../../../../lib/rapport-chantier.js';
import { AuthenticationError } from '../../../../../../../lib/errors/index.js';

// Aperçu du rapport d'une période, avant soumission : rien n'est enregistré.
// ?dateDebut=AAAA-MM-JJ&dateFin=AAAA-MM-JJ&sections=journal,taches,… (toutes par défaut)

async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');
  requireTenant(session);
  requireRole(session, DROITS.redigerRapport);
  const chantierId = await parseChantierId(params, session);
  const chantier = await verifyChantierAcces(chantierId, session);

  const { searchParams } = new URL(request.url);
  const periode = lirePeriode(searchParams.get('dateDebut'), searchParams.get('dateFin'));
  const demandees = searchParams.get('sections');
  const sections = lireSections(
    demandees === null ? null : Object.fromEntries(demandees.split(',').map((s) => [s, true])),
    session.user.roleEntreprise
  );

  return successResponse(await donneesRapport(chantier, periode, sections));
}

export const GET = apiHandler(handleGET);
