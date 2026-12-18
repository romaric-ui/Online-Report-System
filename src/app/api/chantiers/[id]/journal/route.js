import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { journalRepo } from '../../../../../../lib/repositories/journal.repository.js';
import { successResponse, createdResponse, errorResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../../lib/tenant.js';
import { DROITS } from '../../../../../../lib/droits.js';
import { AuthenticationError } from '../../../../../../lib/errors/index.js';
import { lireEntree, refuserJourDejaRempli } from '../../../../../../lib/journal-chantier.js';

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

  requireTenant(session);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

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

  requireTenant(session);
  requireRole(session, DROITS.tenirJournal);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  // Un jour déjà rempli se complète (PUT …/journal/[journalId]) : 409 JOURNAL_EXISTANT
  const entree = lireEntree(await request.json());
  await refuserJourDejaRempli(journalRepo, chantierId, entree.date_journal);
  const journal = await journalRepo.create({
    ...entree,
    id_chantier: chantierId,
    redige_par: parseInt(session.user.id, 10),
  });

  return createdResponse({ message: 'Journal créé avec succès', id_journal: journal.id_journal });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
