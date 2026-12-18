import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/options';
import { materielRepo } from '../../../../../lib/repositories/materiel.repository.js';
import { apiHandler, successResponse, estEnUsage } from '../../../../../lib/api-response.js';
import { requireTenant, requireRole } from '../../../../../lib/tenant.js';
import { DROITS } from '../../../../../lib/droits.js';
import { valeurEnum } from '../../../../../lib/enums.js';
import { AuthenticationError, AuthorizationError, ConflictError, ValidationError } from '../../../../../lib/errors/index.js';

async function parseMaterielId(params) {
  const resolvedParams = await params;
  const id = parseInt(resolvedParams.id, 10);
  if (!id || Number.isNaN(id) || id <= 0) throw new ValidationError('ID matériel invalide');
  return id;
}

async function verifyMaterielEntreprise(materielId, entrepriseId) {
  const item = await materielRepo.findById(materielId);
  if (parseInt(item.id_entreprise, 10) !== parseInt(entrepriseId, 10)) {
    throw new AuthorizationError('Non autorisé pour ce matériel');
  }
  return item;
}

async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  const materielId = await parseMaterielId(params);
  const item = await verifyMaterielEntreprise(materielId, entrepriseId);
  return successResponse(item);
}

async function handlePUT(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererEntreprise);
  const materielId = await parseMaterielId(params);
  await verifyMaterielEntreprise(materielId, entrepriseId);

  const body = await request.json();
  const updatableFields = [
    'nom', 'categorie', 'reference', 'numero_serie', 'marque', 'etat',
    'date_achat', 'prix_achat', 'date_prochaine_maintenance', 'localisation', 'notes',
  ];

  const sanitizedData = {};
  updatableFields.forEach((key) => {
    if (body[key] !== undefined) {
      sanitizedData[key] = body[key] === '' ? null : body[key];
    }
  });

  if (Object.keys(sanitizedData).length === 0) throw new ValidationError('Aucune donnée valide à mettre à jour');
  if ('categorie' in sanitizedData) valeurEnum('categorie_materiel', sanitizedData.categorie, { requis: true, champ: 'categorie' });
  if ('etat' in sanitizedData) valeurEnum('etat_materiel', sanitizedData.etat, { requis: true, champ: 'etat' });
  if ('nom' in sanitizedData && !sanitizedData.nom) throw new ValidationError('Le nom est requis');

  await materielRepo.update(materielId, sanitizedData);
  return successResponse({ message: 'Matériel modifié avec succès' });
}

async function handleDELETE(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererEntreprise);
  const materielId = await parseMaterielId(params);
  await verifyMaterielEntreprise(materielId, entrepriseId);

  // Un matériel déjà sorti sur un chantier garde son historique : il se passe hors service
  try {
    await materielRepo.delete(materielId);
  } catch (error) {
    if (estEnUsage(error)) {
      throw new ConflictError('Ce matériel a déjà été sorti sur un chantier : passez-le hors service', 'MATERIEL_SORTI');
    }
    throw error;
  }
  return successResponse({ message: 'Matériel supprimé avec succès' });
}

export const GET = apiHandler(handleGET);
export const PUT = apiHandler(handlePUT);
export const DELETE = apiHandler(handleDELETE);
