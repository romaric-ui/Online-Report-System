import { getServerSession } from 'next-auth';
import { authOptions } from '../../../../auth/[...nextauth]/options';
import { chantierRepo } from '../../../../../../../lib/repositories/chantier.repository.js';
import { apiHandler, successResponse } from '../../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../../../lib/tenant.js';
import { DROITS } from '../../../../../../../lib/droits.js';
import { validateId } from '../../../../../../../lib/security.js';
import { valeurEnum } from '../../../../../../../lib/enums.js';
import {
  contenuPourRole, lireJson, libellePeriodeRapport, nomComplet, LONGUEUR_COMMENTAIRE,
} from '../../../../../../../lib/rapport-chantier.js';
import { sendReportDecisionEmail } from '../../../../../../../lib/email-service.js';
import {
  AuthenticationError, AuthorizationError, ConflictError, NotFoundError, ValidationError,
} from '../../../../../../../lib/errors/index.js';

// Un rapport de chantier soumis : lecture (contenu figé), décision (valider / rejeter), suppression.

async function contexte(params) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');
  requireTenant(session);
  requireRole(session, DROITS.redigerRapport);
  const chantierId = await parseChantierId(params, session);
  const chantier = await verifyChantierAcces(chantierId, session);
  const v = validateId((await params).rapportId, 'ID rapport');
  if (!v.isValid) throw new ValidationError(v.error);
  return { session, chantierId, chantier, rapportId: v.value, userId: parseInt(session.user.id, 10) };
}

// Le rapport doit appartenir au chantier de l'URL, lui-même vérifié pour la session
async function chargerRapport(rapportId, chantierId) {
  const [rapport] = await chantierRepo.raw(
    `SELECT r.*, a.prenom AS auteur_prenom, a.nom AS auteur_nom, a.email AS auteur_email,
       v.prenom AS validateur_prenom, v.nom AS validateur_nom
     FROM RapportChantier r
     LEFT JOIN Utilisateur a ON a.id_utilisateur = r.id_auteur
     LEFT JOIN Utilisateur v ON v.id_utilisateur = r.id_validateur
     WHERE r.id_rapport_chantier = ? AND r.id_chantier = ?
     LIMIT 1`,
    [rapportId, chantierId]
  );
  if (!rapport) throw new NotFoundError('Rapport introuvable');
  return rapport;
}

async function handleGET(request, { params }) {
  const { session, chantierId, rapportId } = await contexte(params);
  const rapport = await chargerRapport(rapportId, chantierId);
  delete rapport.auteur_email;
  return successResponse({
    ...rapport,
    sections: lireJson(rapport.sections) || [],
    contenu: contenuPourRole(rapport.contenu, session.user.roleEntreprise),
  });
}

async function handlePUT(request, { params }) {
  const { session, chantierId, chantier, rapportId, userId } = await contexte(params);
  requireRole(session, DROITS.validerRapport);

  const body = await request.json().catch(() => ({}));
  if (valeurEnum('statut_rapport', body.statut, { requis: true, champ: 'statut' }) === 'en_attente') {
    throw new ValidationError('Décision invalide (valeurs possibles : valide, rejete)');
  }
  const commentaire = String(body.commentaire ?? '').trim();
  if (commentaire.length > LONGUEUR_COMMENTAIRE) {
    throw new ValidationError(`Commentaire limité à ${LONGUEUR_COMMENTAIRE} caractères`);
  }
  if (body.statut === 'rejete' && !commentaire) {
    throw new ValidationError('Indiquez la raison du rejet');
  }

  const rapport = await chargerRapport(rapportId, chantierId);
  if (parseInt(rapport.id_auteur, 10) === userId) {
    throw new AuthorizationError('Vous ne pouvez pas valider votre propre rapport');
  }

  // Une seule décision : deux validateurs simultanés ne s'écrasent pas
  const resultat = await chantierRepo.raw(
    `UPDATE RapportChantier
     SET statut = ?, commentaire = ?, id_validateur = ?, date_decision = NOW()
     WHERE id_rapport_chantier = ? AND id_chantier = ? AND statut = 'en_attente'`,
    [body.statut, commentaire || null, userId, rapportId, chantierId]
  );
  if (!resultat.affectedRows) throw new ConflictError('Ce rapport a déjà été traité');

  // La décision est enregistrée même si l'email échoue ; la page le signale
  let emailEnvoye = false;
  if (rapport.auteur_email) {
    const envoi = await sendReportDecisionEmail({
      to: rapport.auteur_email,
      nomDestinataire: nomComplet({ prenom: rapport.auteur_prenom, nom: rapport.auteur_nom }),
      nomChantier: chantier.nom,
      periode: libellePeriodeRapport(rapport.date_debut, rapport.date_fin),
      valide: body.statut === 'valide',
      commentaire,
      validateur: nomComplet(session.user),
      chemin: `/chantiers/${chantier.numero}/rapport-auto`,
    });
    emailEnvoye = envoi.success;
  }

  return successResponse({ message: body.statut === 'valide' ? 'Rapport validé' : 'Rapport rejeté', emailEnvoye });
}

// Seul l'auteur supprime son rapport, tant qu'il n'est pas validé : un rapport validé reste au dossier
async function handleDELETE(request, { params }) {
  const { chantierId, rapportId, userId } = await contexte(params);
  const rapport = await chargerRapport(rapportId, chantierId);
  if (parseInt(rapport.id_auteur, 10) !== userId) {
    throw new AuthorizationError('Seul son auteur peut supprimer ce rapport');
  }
  if (rapport.statut === 'valide') throw new ConflictError('Un rapport validé ne peut plus être supprimé');

  await chantierRepo.raw(
    `DELETE FROM RapportChantier WHERE id_rapport_chantier = ? AND id_chantier = ? AND statut != 'valide'`,
    [rapportId, chantierId]
  );
  return successResponse({ message: 'Rapport supprimé' });
}

export const GET = apiHandler(handleGET);
export const PUT = apiHandler(handlePUT);
export const DELETE = apiHandler(handleDELETE);
