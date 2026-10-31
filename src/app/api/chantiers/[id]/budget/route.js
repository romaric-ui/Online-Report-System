import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { budgetRepo } from '../../../../../../lib/repositories/budget.repository.js';
import { apiHandler, successResponse, createdResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierEntreprise, parseChantierId } from '../../../../../../lib/tenant.js';
import { DROITS } from '../../../../../../lib/droits.js';
import { AuthenticationError, ValidationError } from '../../../../../../lib/errors/index.js';
import { checkFeature } from '../../../../../../lib/plan-guard.js';

async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.suivreBudget);
  await checkFeature(entrepriseId, 'budget');
  const chantierId = await parseChantierId(params);
  await verifyChantierEntreprise(chantierId, entrepriseId);

  const synthese = await budgetRepo.getSynthese(chantierId);
  return successResponse(synthese);
}

async function handlePOST(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererBudget);
  const chantierId = await parseChantierId(params);
  await verifyChantierEntreprise(chantierId, entrepriseId);

  const body = await request.json();
  const { budget_total, devise } = body;

  if (!budget_total || isNaN(parseFloat(budget_total))) {
    throw new ValidationError('Le budget total est requis et doit être un nombre');
  }

  const existing = await budgetRepo.findByChantier(chantierId);
  if (existing) throw new ValidationError('Un budget existe déjà pour ce chantier. Utilisez PUT pour le modifier.');

  const budget = await budgetRepo.create({
    id_chantier: chantierId,
    budget_total: parseFloat(budget_total),
    devise: devise || 'XOF',
  });

  return createdResponse({ message: 'Budget créé avec succès', id_budget: budget.id_budget });
}

async function handlePUT(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererBudget);
  const chantierId = await parseChantierId(params);
  await verifyChantierEntreprise(chantierId, entrepriseId);

  const body = await request.json();
  const { budget_total, devise } = body;

  if (!budget_total || isNaN(parseFloat(budget_total))) {
    throw new ValidationError('Le budget total est requis et doit être un nombre');
  }

  const existing = await budgetRepo.findByChantier(chantierId);
  if (!existing) throw new ValidationError('Aucun budget défini pour ce chantier. Utilisez POST pour en créer un.');

  await budgetRepo.update(existing.id_budget, {
    budget_total: parseFloat(budget_total),
    ...(devise ? { devise } : {}),
  });

  return successResponse({ message: 'Budget modifié avec succès' });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
export const PUT = apiHandler(handlePUT);
