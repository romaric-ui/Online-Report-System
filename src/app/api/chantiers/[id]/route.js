import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/options';
import { chantierRepo } from '../../../../../lib/repositories/chantier.repository.js';
import { successResponse, errorResponse, estEnUsage } from '../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../lib/tenant.js';
import { valeurEnum } from '../../../../../lib/enums.js';
import { DROITS } from '../../../../../lib/droits.js';
import { AuthenticationError, ConflictError, ValidationError } from '../../../../../lib/errors/index.js';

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
  const chantierId = await parseChantierId(params);
  await verifyChantierAcces(chantierId, session);
  const chantierWithStats = await chantierRepo.findWithStats(chantierId);

  return successResponse(chantierWithStats);
}

async function handlePUT(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new AuthenticationError('Non authentifié');
  }

  requireTenant(session);
  requireRole(session, DROITS.gererChantier);
  const chantierId = await parseChantierId(params);
  await verifyChantierAcces(chantierId, session);

  const body = await request.json();
  const sanitizedData = {};
  const updatableFields = [
    'nom', 'reference', 'client_nom', 'client_telephone', 'client_email',
    'adresse', 'ville', 'pays', 'latitude', 'longitude', 'date_debut',
    'date_fin_prevue', 'date_fin_reelle', 'statut', 'progression',
    'budget_prevu', 'image_url', 'description'
  ];

  updatableFields.forEach((key) => {
    if (body[key] !== undefined) {
      sanitizedData[key] = body[key] === '' ? null : body[key];
    }
  });

  if (Object.keys(sanitizedData).length === 0) {
    throw new ValidationError('Aucune donnée valide à mettre à jour');
  }
  if ('statut' in sanitizedData) valeurEnum('statut_chantier', sanitizedData.statut, { requis: true, champ: 'statut' });

  await chantierRepo.update(chantierId, sanitizedData);
  return successResponse({ message: 'Chantier modifié avec succès' });
}

async function handleDELETE(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new AuthenticationError('Non authentifié');
  }

  requireTenant(session);
  requireRole(session, DROITS.supprimerChantier);
  const chantierId = await parseChantierId(params);
  await verifyChantierAcces(chantierId, session);
  // Un chantier qui a un historique (pointages, dépenses, sécurité, journal, photos, documents,
  // rapports) ne s'efface pas : la base le refuse ; il se clôt (Terminé ou Annulé)
  try {
    await chantierRepo.delete(chantierId);
  } catch (error) {
    if (estEnUsage(error)) {
      throw new ConflictError('Ce chantier a un historique : passez-le en Terminé ou Annulé', 'CHANTIER_HISTORIQUE');
    }
    throw error;
  }

  return successResponse({ message: 'Chantier supprimé avec succès' });
}

export const GET = apiHandler(handleGET);
export const PUT = apiHandler(handlePUT);
export const DELETE = apiHandler(handleDELETE);
