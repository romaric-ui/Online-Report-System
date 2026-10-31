import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { journalRepo } from '../../../../../../lib/repositories/journal.repository.js';
import { successResponse, createdResponse, errorResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierEntreprise, parseChantierId } from '../../../../../../lib/tenant.js';
import { DROITS } from '../../../../../../lib/droits.js';
import { AuthenticationError } from '../../../../../../lib/errors/index.js';
import { jourLocal } from '../../../../../../lib/dates.js';

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new AuthenticationError('Non authentifié');
  }

  const entrepriseId = requireTenant(session);
  const chantierId = await parseChantierId(params);
  await verifyChantierEntreprise(chantierId, entrepriseId);

  const { searchParams } = new URL(request.url);
  const page = parseInt(searchParams.get('page') || '1', 10);
  const limit = parseInt(searchParams.get('limit') || '30', 10);

  const journals = await journalRepo.findByChantier(chantierId, { page, limit });
  return successResponse(journals);
}

async function handlePOST(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new AuthenticationError('Non authentifié');
  }

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererChantier);
  const chantierId = await parseChantierId(params);
  await verifyChantierEntreprise(chantierId, entrepriseId);

  const body = await request.json();
  const {
    date_journal,
    meteo,
    resume,
    travaux_realises,
    problemes,
    decisions,
    observations,
  } = body;

  const journal = await journalRepo.create({
    id_chantier: chantierId,
    date_journal: date_journal || jourLocal(),
    meteo: meteo || null,
    resume: resume || null,
    travaux_realises: travaux_realises || null,
    problemes: problemes || null,
    decisions: decisions || null,
    observations: observations || null,
    redige_par: parseInt(session.user.id, 10),
  });

  return createdResponse({ message: 'Journal créé avec succès', id_journal: journal.id_journal });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
