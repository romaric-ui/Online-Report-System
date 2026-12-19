import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { tacheRepo } from '../../../../../../lib/repositories/tache.repository.js';
import { chantierRepo } from '../../../../../../lib/repositories/chantier.repository.js';
import { successResponse, createdResponse, errorResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../../lib/tenant.js';
import { valeurEnum } from '../../../../../../lib/enums.js';
import { DROITS } from '../../../../../../lib/droits.js';
import { AuthenticationError, AuthorizationError, ValidationError } from '../../../../../../lib/errors/index.js';
import { resolveLotId } from '../../../../../../lib/import-taches-service.js';
import { erreurAvancement } from '../../../../../../lib/taches.js';

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

// Un lot doit être celui du chantier, une personne assignée doit être membre de l'entreprise
async function verifierLiens(chantierId, entrepriseId, { id_lot, assignee_a }) {
  if (id_lot) {
    const lots = await tacheRepo.raw('SELECT 1 FROM Lot WHERE id_lot = ? AND id_chantier = ? LIMIT 1', [parseInt(id_lot, 10), chantierId]);
    if (!lots.length) throw new ValidationError('Lot introuvable sur ce chantier');
  }
  if (assignee_a) {
    const membres = await tacheRepo.raw('SELECT 1 FROM Utilisateur WHERE id_utilisateur = ? AND id_entreprise = ? LIMIT 1', [parseInt(assignee_a, 10), entrepriseId]);
    if (!membres.length) throw new ValidationError('La personne assignée ne fait pas partie de l’entreprise');
  }
}

async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new AuthenticationError('Non authentifié');
  }

  requireTenant(session);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const { searchParams } = new URL(request.url);
  const statut = searchParams.get('statut') || undefined;
  const lotId = searchParams.get('lotId') ? parseInt(searchParams.get('lotId'), 10) : undefined;

  const taches = await tacheRepo.findByChantier(chantierId, { statut, lotId });
  return successResponse(taches);
}

async function handlePOST(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new AuthenticationError('Non authentifié');
  }

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererChantier);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const body = await request.json();
  const {
    nom,
    description,
    date_debut,
    date_fin_prevue,
    statut,
    priorite,
    id_lot,
    lot,
    assignee_a,
    pourcentage,
    duree_jours,
  } = body;

  if (!nom) {
    throw new ValidationError('Le nom de la tâche est requis');
  }

  if (date_debut && date_fin_prevue && date_fin_prevue < date_debut) {
    throw new ValidationError('La date de fin doit être supérieure ou égale à la date de début');
  }
  valeurEnum('statut_tache', statut, { champ: 'statut' });
  valeurEnum('priorite', priorite);
  const erreurPct = erreurAvancement(statut || 'a_faire', pourcentage);
  if (erreurPct) throw new ValidationError(erreurPct);

  await verifierLiens(chantierId, entrepriseId, { id_lot, assignee_a });

  const tache = await tacheRepo.create({
    id_chantier: chantierId,
    id_lot: id_lot ? parseInt(id_lot, 10) : await resolveLotId(chantierId, lot),
    nom,
    description: description || null,
    pourcentage: pourcentage !== undefined ? pourcentage : 0,
    duree_jours: duree_jours ? parseInt(duree_jours, 10) || null : null,
    date_debut: date_debut || null,
    date_fin_prevue: date_fin_prevue || null,
    statut: statut || 'a_faire',
    priorite: priorite || 'normale',
    assignee_a: assignee_a ? parseInt(assignee_a, 10) : null,
  });

  await chantierRepo.updateProgression(chantierId);
  return createdResponse({ message: 'Tâche créée avec succès', id_tache: tache.id_tache });
}

async function handlePUT(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new AuthenticationError('Non authentifié');
  }

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererChantier);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const body = await request.json();
  const { id_tache } = body;
  if (!id_tache) {
    throw new ValidationError('ID tâche manquant');
  }

  const tache = await tacheRepo.findById(id_tache);
  if (parseInt(tache.id_chantier, 10) !== chantierId) {
    throw new AuthorizationError('Non autorisé pour cette tâche');
  }

  const updatableFields = [
    'nom', 'description', 'date_debut', 'date_fin_prevue', 'date_fin_reelle',
    'statut', 'priorite', 'id_lot', 'assignee_a', 'pourcentage', 'duree_jours'
  ];

  const sanitizedData = {};
  updatableFields.forEach((key) => {
    if (body[key] !== undefined) {
      sanitizedData[key] = body[key] === '' ? null : body[key];
    }
  });

  // Lot fourni par son nom (formulaire) : résoudre en id_lot
  if (body.id_lot === undefined && body.lot !== undefined) {
    sanitizedData.id_lot = await resolveLotId(chantierId, body.lot);
  }

  if (Object.keys(sanitizedData).length === 0) {
    throw new ValidationError('Aucune donnée valide à mettre à jour');
  }

  if ('statut' in sanitizedData) valeurEnum('statut_tache', sanitizedData.statut, { requis: true, champ: 'statut' });
  if ('priorite' in sanitizedData) valeurEnum('priorite', sanitizedData.priorite, { requis: true });
  // Statut et avancement contrôlés ensemble, avec la valeur déjà enregistrée pour celui qui n'est pas envoyé
  if ('statut' in sanitizedData || 'pourcentage' in sanitizedData) {
    const erreurPct = erreurAvancement(
      sanitizedData.statut ?? tache.statut,
      'pourcentage' in sanitizedData ? sanitizedData.pourcentage : tache.pourcentage,
    );
    if (erreurPct) throw new ValidationError(erreurPct);
  }
  await verifierLiens(chantierId, entrepriseId, sanitizedData);

  const mergedDebut     = sanitizedData.date_debut     !== undefined ? sanitizedData.date_debut     : tache.date_debut;
  const mergedFinPrevue = sanitizedData.date_fin_prevue !== undefined ? sanitizedData.date_fin_prevue : tache.date_fin_prevue;
  if (mergedDebut && mergedFinPrevue && mergedFinPrevue < mergedDebut) {
    throw new ValidationError('La date de fin doit être supérieure ou égale à la date de début');
  }

  await tacheRepo.update(id_tache, sanitizedData);

  if (sanitizedData.pourcentage !== undefined || sanitizedData.statut !== undefined) {
    await chantierRepo.updateProgression(chantierId);
  }

  return successResponse({ message: 'Tâche modifiée avec succès' });
}

async function handleDELETE(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new AuthenticationError('Non authentifié');
  }

  requireTenant(session);
  requireRole(session, DROITS.gererChantier);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const { id_tache } = await request.json();
  if (!id_tache) {
    throw new ValidationError('ID tâche manquant');
  }

  const tache = await tacheRepo.findById(id_tache);
  if (parseInt(tache.id_chantier, 10) !== chantierId) {
    throw new AuthorizationError('Non autorisé pour cette tâche');
  }

  // tacheRepo.delete recalcule la progression dans la même transaction
  await tacheRepo.delete(id_tache);
  return successResponse({ message: 'Tâche supprimée avec succès' });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
export const PUT = apiHandler(handlePUT);
export const DELETE = apiHandler(handleDELETE);
