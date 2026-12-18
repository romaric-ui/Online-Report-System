import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/options';
import { chantierRepo } from '../../../../../lib/repositories/chantier.repository.js';
import { successResponse, errorResponse, estEnUsage } from '../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../lib/tenant.js';
import { chantierSuiviRepo } from '../../../../../lib/repositories/chantier-suivi.repository.js';
import { estClos, lireModification, differences } from '../../../../../lib/chantier-statut.js';
import { jourLocal } from '../../../../../lib/dates.js';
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
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);
  const [chantierWithStats, pause, nbModifications] = await Promise.all([
    chantierRepo.findWithStats(chantierId),
    chantierSuiviRepo.pauseEnCours(chantierId),
    chantierSuiviRepo.nbModifications(chantierId),
  ]);

  return successResponse({ ...chantierWithStats, pause, nb_modifications: nbModifications });
}

// Modification par la fenêtre « Modifier le chantier » : champs de CHAMPS_MODIFIABLES seulement
// (ni avancement, ni budget, ni statut : voir lib/chantier-statut.js), chaque changement gardé dans
// ChantierHistorique avec son auteur.
async function handlePUT(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new AuthenticationError('Non authentifié');
  }

  requireTenant(session);
  requireRole(session, DROITS.gererChantier);
  const chantierId = await parseChantierId(params, session);
  const chantier = await verifyChantierAcces(chantierId, session);

  const body = await request.json();
  const refuses = ['statut', 'progression', 'budget_prevu', 'date_fin_reelle'].filter((c) => body[c] !== undefined);
  if (refuses.length) {
    throw new ValidationError(`Non modifiable ici : ${refuses.join(', ')} (statut par ses actions, budget dans l’onglet Budget, avancement calculé par les tâches)`);
  }
  if (estClos(chantier.statut)) {
    throw new ConflictError('Ce chantier est terminé ou annulé : l’administrateur doit le rouvrir pour le modifier', 'CHANTIER_CLOS');
  }

  const donnees = lireModification(body);
  if (!Object.keys(donnees).length) throw new ValidationError('Aucune donnée valide à mettre à jour');

  const debut = 'date_debut' in donnees ? donnees.date_debut : (chantier.date_debut ? jourLocal(chantier.date_debut) : null);
  const finPrevue = 'date_fin_prevue' in donnees ? donnees.date_fin_prevue : (chantier.date_fin_prevue ? jourLocal(chantier.date_fin_prevue) : null);
  if (debut && finPrevue && finPrevue < debut) {
    throw new ValidationError('La date de fin doit être supérieure ou égale à la date de début');
  }

  const changements = differences(chantier, donnees);
  if (!changements.length) return successResponse({ message: 'Aucune modification', modifications: 0 });

  // La date de début ne peut pas passer après la première activité enregistrée
  if (changements.some((c) => c.champ === 'date_debut') && donnees.date_debut) {
    const premiere = await chantierSuiviRepo.premiereActivite(chantierId);
    if (premiere && donnees.date_debut > premiere) {
      throw new ValidationError(`Le chantier a déjà de l’activité le ${premiere.split('-').reverse().join('/')} : la date de début ne peut pas être après ce jour`);
    }
  }

  const maj = Object.fromEntries(changements.map((c) => [c.champ, donnees[c.champ]]));
  await chantierSuiviRepo.enregistrerModification(chantierId, maj, changements, parseInt(session.user.id, 10));
  return successResponse({ message: 'Chantier modifié avec succès', modifications: changements.length });
}

async function handleDELETE(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    throw new AuthenticationError('Non authentifié');
  }

  requireTenant(session);
  requireRole(session, DROITS.supprimerChantier);
  const chantierId = await parseChantierId(params, session);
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
