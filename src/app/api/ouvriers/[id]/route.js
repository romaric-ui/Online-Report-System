import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/options';
import { ouvrierRepo } from '../../../../../lib/repositories/ouvrier.repository.js';
import { apiHandler, successResponse, estEnUsage } from '../../../../../lib/api-response.js';
import { requireTenant, requireRole } from '../../../../../lib/tenant.js';
import { DROITS, masquerTauxHoraire } from '../../../../../lib/droits.js';
import { valeurEnum } from '../../../../../lib/enums.js';
import { AuthenticationError, AuthorizationError, ConflictError, ValidationError } from '../../../../../lib/errors/index.js';

async function parseOuvrierId(params) {
  const resolvedParams = await params;
  const id = parseInt(resolvedParams.id, 10);
  if (!id || Number.isNaN(id) || id <= 0) {
    throw new ValidationError('ID ouvrier invalide');
  }
  return id;
}

async function verifyOuvrierEntreprise(ouvrierId, entrepriseId) {
  const ouvrier = await ouvrierRepo.findById(ouvrierId);
  if (parseInt(ouvrier.id_entreprise, 10) !== parseInt(entrepriseId, 10)) {
    throw new AuthorizationError('Non autorisé pour cet ouvrier');
  }
  return ouvrier;
}

async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  const ouvrierId = await parseOuvrierId(params);
  const ouvrier = await verifyOuvrierEntreprise(ouvrierId, entrepriseId);

  return successResponse(masquerTauxHoraire(session.user.roleEntreprise, ouvrier));
}

async function handlePUT(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererEntreprise);
  const ouvrierId = await parseOuvrierId(params);
  await verifyOuvrierEntreprise(ouvrierId, entrepriseId);

  const body = await request.json();
  const updatableFields = ['nom', 'prenom', 'telephone', 'poste', 'specialite', 'taux_horaire', 'statut', 'date_embauche'];

  const sanitizedData = {};
  updatableFields.forEach((key) => {
    if (body[key] !== undefined) {
      sanitizedData[key] = body[key] === '' ? null : body[key];
    }
  });

  if (Object.keys(sanitizedData).length === 0) {
    throw new ValidationError('Aucune donnée valide à mettre à jour');
  }
  if ('statut' in sanitizedData) valeurEnum('statut_ouvrier', sanitizedData.statut, { requis: true, champ: 'statut' });
  if ('nom' in sanitizedData && !sanitizedData.nom) throw new ValidationError('Le nom est requis');
  if ('prenom' in sanitizedData && !sanitizedData.prenom) throw new ValidationError('Le prénom est requis');

  await ouvrierRepo.update(ouvrierId, sanitizedData);
  return successResponse({ message: 'Ouvrier modifié avec succès' });
}

async function handleDELETE(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererEntreprise);
  const ouvrierId = await parseOuvrierId(params);
  await verifyOuvrierEntreprise(ouvrierId, entrepriseId);

  // Un ouvrier pointé garde son historique (clé étrangère de Pointage) : il se passe en inactif
  try {
    await ouvrierRepo.delete(ouvrierId);
  } catch (error) {
    if (estEnUsage(error)) {
      throw new ConflictError('Cet ouvrier a des pointages : passez-le en inactif pour le retirer des listes', 'OUVRIER_POINTE');
    }
    throw error;
  }
  return successResponse({ message: 'Ouvrier supprimé avec succès' });
}

export const GET = apiHandler(handleGET);
export const PUT = apiHandler(handlePUT);
export const DELETE = apiHandler(handleDELETE);
