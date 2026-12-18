import { getServerSession } from 'next-auth';
import { authOptions } from '../../../../auth/[...nextauth]/options';
import { BaseRepository } from '../../../../../../../lib/repositories/base.repository.js';
import { apiHandler, successResponse } from '../../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../../../lib/tenant.js';
import { DROITS, aLeDroit } from '../../../../../../../lib/droits.js';
import { validateId } from '../../../../../../../lib/security.js';
import { supprimerFichier } from '../../../../../../../lib/fichiers.js';
import { peutSupprimerPhoto, estValidee } from '../../../../../../../lib/photos.js';
import { journaliser } from '../../../../../../../lib/journal-securite.js';
import {
  AuthenticationError, AuthorizationError, ConflictError, NotFoundError, ValidationError,
} from '../../../../../../../lib/errors/index.js';

const photoRepo = new BaseRepository('PhotoChantier', 'id_photo');

// Photo du chantier de l'URL, après les contrôles de session et d'accès au chantier
async function contexte(params) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');
  requireTenant(session);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const id = validateId((await params).photoId, 'ID photo');
  if (!id.isValid) throw new ValidationError(id.error);
  const photo = await photoRepo.findOneBy('id_photo = ? AND id_chantier = ?', [id.value, chantierId]);
  if (!photo) throw new NotFoundError('Photo introuvable');
  return { session, chantierId, photo };
}

// Valider (verrouille la photo) ou retirer la validation : l'administrateur seul
async function handlePUT(request, { params }) {
  const { session, photo } = await contexte(params);
  requireRole(session, DROITS.validerPhoto);

  const { validee } = await request.json();
  if (typeof validee !== 'boolean') throw new ValidationError('Indiquez validee : true ou false');

  await photoRepo.update(photo.id_photo, validee
    ? { validee_par: parseInt(session.user.id, 10), validee_le: new Date() }
    : { validee_par: null, validee_le: null });
  return successResponse({ message: validee ? 'Photo validée' : 'Validation retirée', id_photo: photo.id_photo });
}

// Supprimer : règle de peutSupprimerPhoto ; la ligne d'abord, le fichier ensuite (jamais de ligne sans fichier)
async function handleDELETE(request, { params }) {
  const { session, chantierId, photo } = await contexte(params);
  if (!peutSupprimerPhoto(photo, session)) {
    throw new AuthorizationError(estValidee(photo)
      ? 'Photo validée : seul l’administrateur peut la supprimer'
      : 'Seuls l’auteur de la photo, l’administrateur et le chef de chantier peuvent la supprimer');
  }

  // Hors administrateur, la photo ne doit pas avoir été validée entre la lecture et la suppression
  const resultat = aLeDroit(session.user.roleEntreprise, 'validerPhoto')
    ? await photoRepo.raw('DELETE FROM PhotoChantier WHERE id_photo = ?', [photo.id_photo])
    : await photoRepo.raw('DELETE FROM PhotoChantier WHERE id_photo = ? AND validee_le IS NULL', [photo.id_photo]);
  if (!resultat?.affectedRows) throw new ConflictError('Photo validée entre-temps : seul l’administrateur peut la supprimer');
  await supprimerFichier(photo.url);
  await journaliser('photo_supprimee', {
    session, request, detail: `chantier ${chantierId}, photo ${photo.id_photo}${estValidee(photo) ? ', validée' : ''}`,
  });
  return successResponse({ message: 'Photo supprimée' });
}

export const PUT = apiHandler(handlePUT);
export const DELETE = apiHandler(handleDELETE);
