import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/options';
import { reportRepo } from '../../../../../lib/repositories/report.repository.js';
import { apiHandler, successResponse } from '../../../../../lib/api-response.js';
import { requireRole, verifyChantierAcces } from '../../../../../lib/tenant.js';
import { DROITS } from '../../../../../lib/droits.js';
import { validateId } from '../../../../../lib/security.js';
import { exigerCompteRapports, rapportVisible } from '../../../../../lib/acces-rapport.js';
import { nettoyerFormulaire, champsManquants, versColonnes, versFormulaire } from '../../../../../lib/rapport-inspection.js';
import { valideursDuChantier, nomComplet } from '../../../../../lib/rapport-chantier.js';
import { sendRapportAValiderEmail } from '../../../../../lib/email-service.js';
import {
  AuthorizationError, ConflictError, ValidationError,
} from '../../../../../lib/errors/index.js';

// Un rapport d'inspection : lecture (formulaire complet), modification et suppression par son auteur.
// Un rapport d'entreprise validé est définitif ; modifié après un rejet, il repart en validation.

async function contexte(params) {
  const session = await getServerSession(authOptions);
  exigerCompteRapports(session);
  const v = validateId((await params).id, 'ID rapport');
  if (!v.isValid) throw new ValidationError(v.error);
  const rapport = await rapportVisible(v.value, session);
  return { session, rapport, userId: parseInt(session.user.id, 10) };
}

// Modifier ou supprimer : l'auteur seul ; pour un rapport d'entreprise, encore membre avec accès au chantier
async function exigerAuteur({ session, rapport, userId }, action) {
  if (parseInt(rapport.id_utilisateur, 10) !== userId) {
    throw new AuthorizationError(`Seul son auteur peut ${action} ce rapport`);
  }
  if (!rapport.id_entreprise) return;
  requireRole(session, DROITS.redigerRapport);
  if (rapport.id_chantier) await verifyChantierAcces(rapport.id_chantier, session);
  if (rapport.statut === 'valide') throw new ConflictError(`Un rapport validé ne peut plus être ${action === 'modifier' ? 'modifié' : 'supprimé'}`);
}

async function handleGET(request, { params }) {
  const { rapport } = await contexte(params);
  const entreprise = Boolean(rapport.id_entreprise);
  return successResponse({
    id_rapport: rapport.id_rapport,
    id_utilisateur: rapport.id_utilisateur,
    id_chantier: rapport.id_chantier,
    chantier_nom: rapport.chantier_nom,
    auteur_prenom: rapport.auteur_prenom,
    auteur_nom: rapport.auteur_nom,
    date_creation: rapport.date_creation,
    date_modification: rapport.date_modification,
    // Validation : rapports d'entreprise seulement
    statut: entreprise ? rapport.statut : null,
    commentaire: entreprise ? rapport.commentaire_admin : null,
    date_validation: entreprise ? rapport.date_validation : null,
    validateur_prenom: entreprise ? rapport.validateur_prenom : null,
    validateur_nom: entreprise ? rapport.validateur_nom : null,
    formulaire: versFormulaire(rapport),
  });
}

async function handlePUT(request, { params }) {
  const ctx = await contexte(params);
  await exigerAuteur(ctx, 'modifier');
  const { session, rapport, userId } = ctx;

  const body = await request.json().catch(() => ({}));
  if (!body.formulaire || typeof body.formulaire !== 'object') throw new ValidationError('Formulaire du rapport manquant');
  const formulaire = nettoyerFormulaire(body.formulaire);
  const manquants = champsManquants(formulaire);
  if (manquants.length) throw new ValidationError(`Champs obligatoires manquants : ${manquants.join(', ')}`);

  const entreprise = Boolean(rapport.id_entreprise);
  await reportRepo.update(rapport.id_rapport, {
    ...versColonnes(formulaire, entreprise ? rapport.chantier_nom : null),
    // Un rapport d'entreprise modifié repart en attente de validation
    ...(entreprise ? { statut: 'en_attente', commentaire_admin: null, id_validateur: null, date_validation: null } : {}),
  });

  let valideurs = 0;
  if (entreprise) {
    const liste = await valideursDuChantier(rapport.id_chantier, rapport.id_entreprise, userId);
    valideurs = liste.length;
    await Promise.all(liste.map((v) => sendRapportAValiderEmail({
      to: v.email,
      nomDestinataire: nomComplet(v),
      nomChantier: rapport.chantier_nom || rapport.nom_chantier,
      numeroRapport: formulaire.noRapport,
      auteur: nomComplet(session.user),
      chemin: `/reports/${rapport.id_rapport}`,
    })));
  }

  return successResponse({ message: entreprise ? 'Rapport modifié et soumis à nouveau' : 'Rapport modifié', valideurs });
}

async function handleDELETE(request, { params }) {
  const ctx = await contexte(params);
  await exigerAuteur(ctx, 'supprimer');
  await reportRepo.delete(ctx.rapport.id_rapport);
  return successResponse({ message: 'Rapport supprimé' });
}

export const GET = apiHandler(handleGET);
export const PUT = apiHandler(handlePUT);
export const DELETE = apiHandler(handleDELETE);
