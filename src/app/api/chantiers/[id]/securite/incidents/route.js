import { getServerSession } from 'next-auth';
import { authOptions } from '../../../../auth/[...nextauth]/options';
import { incidentRepo } from '../../../../../../../lib/repositories/incident.repository.js';
import { successResponse, createdResponse, errorResponse } from '../../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierEntreprise, parseChantierId } from '../../../../../../../lib/tenant.js';
import { valeurEnum } from '../../../../../../../lib/enums.js';
import { DROITS } from '../../../../../../../lib/droits.js';
import { AuthenticationError, ValidationError } from '../../../../../../../lib/errors/index.js';

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  const chantierId = await parseChantierId(params);
  await verifyChantierEntreprise(chantierId, entrepriseId);

  const { searchParams } = new URL(request.url);
  const page = parseInt(searchParams.get('page') || '1', 10);
  const limit = Math.min(parseInt(searchParams.get('limit') || '20', 10), 200);
  const statut = searchParams.get('statut') || undefined;
  const gravite = searchParams.get('gravite') || undefined;

  const incidents = await incidentRepo.findByChantier(chantierId, { page, limit, statut, gravite });
  return successResponse(incidents);
}

async function handlePOST(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.declarerIncident);
  const chantierId = await parseChantierId(params);
  await verifyChantierEntreprise(chantierId, entrepriseId);

  const body = await request.json();
  const {
    type_incident,
    gravite,
    date_incident,
    description,
    lieu,
    victimes,
    temoins,
    causes,
    mesures_immediates,
    actions_correctives,
    jours_arret,
  } = body;

  valeurEnum('type_incident', type_incident, { requis: true });
  valeurEnum('gravite', gravite, { requis: true });
  if (!date_incident) throw new ValidationError('date_incident est requise');
  if (!description) throw new ValidationError('description est requise');

  const incident = await incidentRepo.create({
    id_chantier:         chantierId,
    type_incident,
    gravite,
    date_incident,
    description,
    lieu:                lieu || null,
    victimes:            victimes || null,
    temoins:             temoins || null,
    causes:              causes || null,
    mesures_immediates:  mesures_immediates || null,
    actions_correctives: actions_correctives || null,
    jours_arret:         jours_arret ? parseInt(jours_arret, 10) : 0,
    declare_par:         parseInt(session.user.id, 10),
    statut:              'declare',
  });

  return createdResponse({ id_incident: incident.id_incident, message: 'Incident déclaré avec succès' });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
