import { getServerSession } from 'next-auth';
import { authOptions } from '../../../../auth/[...nextauth]/options';
import { checklistRepo } from '../../../../../../../lib/repositories/checklist.repository.js';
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
  const type_checklist = searchParams.get('type_checklist') || undefined;

  const checklists = await checklistRepo.findByChantier(chantierId, { page, limit, type_checklist });
  return successResponse(checklists);
}

async function handlePOST(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererChantier);
  const chantierId = await parseChantierId(params);
  await verifyChantierEntreprise(chantierId, entrepriseId);

  const body = await request.json();
  const { type_checklist, items = [] } = body;

  valeurEnum('type_checklist', type_checklist, { requis: true });
  if (!Array.isArray(items) || items.length === 0) throw new ValidationError('Au moins une question est requise');

  const checklistId = await checklistRepo.transaction(async (conn) => {
    const [res] = await conn.query(
      'INSERT INTO ChecklistSecurite (id_chantier, date_checklist, type_checklist, remplie_par, statut) VALUES (?, CURDATE(), ?, ?, ?)',
      [chantierId, type_checklist, parseInt(session.user.id, 10), 'en_cours']
    );
    const id = res.insertId;

    for (const item of items) {
      await conn.query(
        'INSERT INTO ItemChecklist (id_checklist, question, categorie) VALUES (?, ?, ?)',
        [id, item.question, item.categorie || null]
      );
    }

    return id;
  });

  return createdResponse({ id_checklist: checklistId, message: 'Checklist créée avec succès' });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
