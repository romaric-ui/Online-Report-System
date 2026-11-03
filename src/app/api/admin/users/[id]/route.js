import { userRepo } from '../../../../../../lib/repositories/user.repository.js';
import { successResponse, errorResponse } from '../../../../../../lib/api-response.js';
import { ValidationError } from '../../../../../../lib/errors/index.js';
import { validateId } from '../../../../../../lib/security';
import { requireAdmin, compteModifiable } from '../../../../../../lib/admin.js';
import { journaliser } from '../../../../../../lib/journal-securite.js';

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

async function parseId(params) {
  const { id } = await params;
  const idValidation = validateId(id, 'ID utilisateur');
  if (!idValidation.isValid) {
    throw new ValidationError(idValidation.error);
  }
  return idValidation.value;
}

async function handlePUT(request, { params }) {
  const session = await requireAdmin();
  const id = await parseId(params);

  const { action } = await request.json();
  if (!action || !['block', 'unblock'].includes(action)) {
    throw new ValidationError('Action invalide');
  }

  if (action === 'block') {
    // Le blocage déconnecte le compte à la relecture suivante de sa session (moins d'une minute)
    await compteModifiable(session, id, { action: 'bloquer' });
    await userRepo.blockUser(id);
    await journaliser('compte_bloque', { session, request, cibleId: id });
    return successResponse({ message: 'Utilisateur bloqué avec succès' });
  }

  await userRepo.findById(id);
  await userRepo.unblockUser(id);
  await journaliser('compte_debloque', { session, request, cibleId: id });
  return successResponse({ message: 'Utilisateur débloqué avec succès' });
}

async function handleDELETE(request, { params }) {
  const session = await requireAdmin();
  const id = await parseId(params);

  await compteModifiable(session, id, { action: 'supprimer' });
  // Rapports supprimés avec le compte, ou rien ne l'est
  await userRepo.transaction(async (conn) => {
    await conn.query('DELETE FROM Rapport WHERE id_utilisateur = ?', [id]);
    await conn.query('DELETE FROM Utilisateur WHERE id_utilisateur = ?', [id]);
  });
  await journaliser('compte_supprime', { session, request, cibleId: id });

  return successResponse({ message: 'Utilisateur supprimé avec succès' });
}

export const PUT = apiHandler(handlePUT);
export const DELETE = apiHandler(handleDELETE);
