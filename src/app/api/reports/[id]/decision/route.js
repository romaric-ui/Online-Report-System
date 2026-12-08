import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { reportRepo } from '../../../../../../lib/repositories/report.repository.js';
import { apiHandler, successResponse } from '../../../../../../lib/api-response.js';
import { requireRole, verifyChantierAcces } from '../../../../../../lib/tenant.js';
import { DROITS } from '../../../../../../lib/droits.js';
import { validateId } from '../../../../../../lib/security.js';
import { valeurEnum } from '../../../../../../lib/enums.js';
import { exigerCompteRapports, rapportVisible } from '../../../../../../lib/acces-rapport.js';
import { nomComplet, LONGUEUR_COMMENTAIRE } from '../../../../../../lib/rapport-chantier.js';
import { sendReportDecisionEmail } from '../../../../../../lib/email-service.js';
import {
  AuthorizationError, ConflictError, ValidationError,
} from '../../../../../../lib/errors/index.js';

// Validation ou rejet d'un rapport d'inspection d'entreprise : chef affecté au chantier ou admin de
// l'entreprise (sans chantier : l'admin seul), jamais son auteur ni l'administration de la plateforme.

async function handlePOST(request, { params }) {
  const session = await getServerSession(authOptions);
  exigerCompteRapports(session);
  requireRole(session, DROITS.validerRapport);
  const v = validateId((await params).id, 'ID rapport');
  if (!v.isValid) throw new ValidationError(v.error);

  const body = await request.json().catch(() => ({}));
  if (valeurEnum('statut_rapport', body.statut, { requis: true, champ: 'statut' }) === 'en_attente') {
    throw new ValidationError('Décision invalide (valeurs possibles : valide, rejete)');
  }
  const commentaire = String(body.commentaire ?? '').trim();
  if (commentaire.length > LONGUEUR_COMMENTAIRE) {
    throw new ValidationError(`Commentaire limité à ${LONGUEUR_COMMENTAIRE} caractères`);
  }
  if (body.statut === 'rejete' && !commentaire) throw new ValidationError('Indiquez la raison du rejet');

  const rapport = await rapportVisible(v.value, session);
  const userId = parseInt(session.user.id, 10);
  if (parseInt(rapport.id_entreprise, 10) !== parseInt(session.user.entrepriseId, 10)) {
    throw new AuthorizationError("Ce rapport n'est pas soumis à validation");
  }
  if (rapport.id_chantier) await verifyChantierAcces(rapport.id_chantier, session);
  else requireRole(session, DROITS.gererEntreprise);
  if (parseInt(rapport.id_utilisateur, 10) === userId) {
    throw new AuthorizationError('Vous ne pouvez pas valider votre propre rapport');
  }

  // Une seule décision : deux validateurs simultanés ne s'écrasent pas
  if (!(await reportRepo.decider(rapport.id_rapport, body.statut, userId, commentaire || null))) {
    throw new ConflictError('Ce rapport a déjà été traité');
  }

  // La décision est enregistrée même si l'email échoue ; la page le signale
  const envoi = await sendReportDecisionEmail({
    to: rapport.auteur_email,
    nomDestinataire: nomComplet({ prenom: rapport.auteur_prenom, nom: rapport.auteur_nom }),
    nomChantier: rapport.chantier_nom || rapport.nom_chantier,
    numeroRapport: rapport.numero_rapport,
    valide: body.statut === 'valide',
    commentaire,
    validateur: nomComplet(session.user),
    chemin: `/reports/${rapport.id_rapport}`,
  });

  return successResponse({ message: body.statut === 'valide' ? 'Rapport validé' : 'Rapport rejeté', emailEnvoye: envoi.success });
}

export const POST = apiHandler(handlePOST);
