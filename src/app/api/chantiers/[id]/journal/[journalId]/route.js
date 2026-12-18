import { getServerSession } from 'next-auth';
import { authOptions } from '../../../../auth/[...nextauth]/options';
import { journalRepo } from '../../../../../../../lib/repositories/journal.repository.js';
import { apiHandler, successResponse } from '../../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../../../lib/tenant.js';
import { DROITS } from '../../../../../../../lib/droits.js';
import { validateId } from '../../../../../../../lib/security.js';
import { AuthenticationError, NotFoundError, ValidationError } from '../../../../../../../lib/errors/index.js';
import { lireEntree, refuserJourDejaRempli } from '../../../../../../../lib/journal-chantier.js';

// Compléter ou corriger une entrée du journal (météo de l'après-midi, travaux de fin de journée…).
// L'auteur d'origine reste affiché ; l'entrée doit appartenir au chantier de l'URL.
async function handlePUT(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  requireTenant(session);
  requireRole(session, DROITS.tenirJournal);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const id = validateId((await params).journalId, 'ID journal');
  if (!id.isValid) throw new ValidationError(id.error);
  const existante = await journalRepo.findOneBy('id_journal = ? AND id_chantier = ?', [id.value, chantierId]);
  if (!existante) throw new NotFoundError('Entrée du journal introuvable');

  const entree = lireEntree(await request.json());
  await refuserJourDejaRempli(journalRepo, chantierId, entree.date_journal, id.value);
  await journalRepo.update(id.value, entree);

  return successResponse({ message: 'Journal mis à jour', id_journal: id.value });
}

export const PUT = apiHandler(handlePUT);
