// Statut d'un chantier : démarrer, mettre en pause, reprendre, terminer, annuler, rouvrir.
// Règles (transitions, droits, motifs) dans lib/chantier-statut.js ; transaction et historique
// dans chantierSuiviRepo.changerStatut.
import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { chantierSuiviRepo } from '../../../../../../lib/repositories/chantier-suivi.repository.js';
import { apiHandler, successResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../../lib/tenant.js';
import { DROITS } from '../../../../../../lib/droits.js';
import { ACTIONS_STATUT, MOTIFS_PAUSE, lirePause } from '../../../../../../lib/chantier-statut.js';
import { journaliser } from '../../../../../../lib/journal-securite.js';
import { createNotification } from '../../../../../../lib/notifications.js';
import { AuthenticationError, ValidationError } from '../../../../../../lib/errors/index.js';

const MESSAGES = {
  demarrer: 'Chantier démarré',
  pause: 'Chantier mis en pause',
  reprendre: 'Chantier repris',
  terminer: 'Chantier terminé',
  annuler: 'Chantier annulé',
  rouvrir: 'Chantier rouvert',
};

const dateFr = (jour) => jour.split('-').reverse().join('/');

// Membres affectés et admins de l'entreprise, prévenus d'une pause ou d'une reprise (sans bloquer la réponse)
async function prevenir(chantier, entrepriseId, auteur, titre, message) {
  const destinataires = await chantierSuiviRepo.aPrevenir(chantier.id_chantier, entrepriseId, auteur);
  await Promise.all(destinataires.map((userId) => createNotification({
    userId, type: 'chantier', titre, message, lien: `/chantiers/${chantier.numero}`,
  })));
}

async function handlePOST(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  const chantierId = await parseChantierId(params, session);
  const chantier = await verifyChantierAcces(chantierId, session);

  const body = await request.json();
  const action = typeof body.action === 'string' ? body.action : '';
  const definition = ACTIONS_STATUT[action];
  if (!definition) throw new ValidationError('Action inconnue');
  requireRole(session, DROITS[definition.droit]);

  const pause = action === 'pause' ? lirePause(body) : null;
  const auteur = parseInt(session.user.id, 10);
  const resultat = await chantierSuiviRepo.changerStatut(chantierId, action, { pause, decalerFin: body.decaler_fin === true }, auteur);

  if (action === 'annuler' || action === 'rouvrir') {
    await journaliser(action === 'annuler' ? 'chantier_annule' : 'chantier_rouvert', {
      session, request, detail: `chantier ${chantierId}`,
    });
  }
  if (action === 'pause') {
    const motif = MOTIFS_PAUSE[pause.motif] + (pause.detail ? ` (${pause.detail})` : '');
    const reprise = pause.reprise_prevue ? ` Reprise prévue le ${dateFr(pause.reprise_prevue)}.` : '';
    await prevenir(chantier, entrepriseId, auteur, `Chantier en pause : ${chantier.nom}`, `Motif : ${motif}. Pas de pointage pendant la pause.${reprise}`);
  }
  if (action === 'reprendre') {
    const fin = resultat.changements.find((c) => c.champ === 'date_fin_prevue');
    const decalage = fin ? ` Fin prévue repoussée au ${dateFr(fin.apres)}.` : '';
    await prevenir(chantier, entrepriseId, auteur, `Chantier repris : ${chantier.nom}`, `Le travail et le pointage reprennent.${decalage}`);
  }

  return successResponse({ message: MESSAGES[action], statut: resultat.statut, changements: resultat.changements });
}

export const POST = apiHandler(handlePOST);
