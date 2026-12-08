import { getServerSession } from 'next-auth';
import { authOptions } from '../auth/[...nextauth]/options';
import { reportRepo } from '../../../../lib/repositories/report.repository.js';
import { apiHandler, successResponse, createdResponse } from '../../../../lib/api-response.js';
import { requireRole, verifyChantierAcces, filtreChantiersVisibles } from '../../../../lib/tenant.js';
import { DROITS } from '../../../../lib/droits.js';
import { validateId } from '../../../../lib/security.js';
import { nettoyerFormulaire, champsManquants, versColonnes } from '../../../../lib/rapport-inspection.js';
import { valideursDuChantier, nomComplet } from '../../../../lib/rapport-chantier.js';
import { exigerCompteRapports } from '../../../../lib/acces-rapport.js';
import { sendRapportAValiderEmail } from '../../../../lib/email-service.js';
import { ValidationError } from '../../../../lib/errors/index.js';

// Rapports d'inspection (formulaire ReportForm).
// Compte particulier : ses rapports, sans validation. Membre d'une entreprise : rapports rattachés à un
// chantier, soumis à la validation d'un chef affecté ou de l'admin (POST /api/reports/[id]/decision).

const LIMITE_GRATUIT = 1; // 1 rapport gratuit pour le plan particulier gratuit

/**
 * Vérifie si un utilisateur particulier (sans entreprise) peut créer un rapport.
 * Approche COUNT dynamique : source de vérité = table Rapport.
 */
async function checkLimiteParticulier(userId) {
  const userRows = await reportRepo.raw(
    `SELECT abonnement_particulier, abonnement_particulier_expire_at
     FROM Utilisateur WHERE id_utilisateur = ? LIMIT 1`,
    [userId]
  );

  if (!userRows.length) return { bloque: true, raison: 'Utilisateur introuvable' };

  const user = userRows[0];
  const isAbonne = user.abonnement_particulier === 'pro'
    && user.abonnement_particulier_expire_at
    && new Date(user.abonnement_particulier_expire_at) > new Date();

  if (isAbonne) return { bloque: false };

  const total = Number(await reportRepo.countByUser(userId));
  if (total >= LIMITE_GRATUIT) {
    return {
      bloque: true,
      paywall: true,
      message: 'Limite gratuite atteinte. Abonnez-vous pour créer plus de rapports.',
    };
  }

  return { bloque: false };
}

function idChantier(valeur) {
  const v = validateId(valeur, 'ID chantier');
  if (!v.isValid) throw new ValidationError('Choisissez le chantier du rapport');
  return v.value;
}

// Colonnes de la liste : ni photos ni tableaux, chargés à l'ouverture d'un rapport
const COLONNES_LISTE = `r.id_rapport, r.numero_affaire, r.numero_rapport, r.nom_chantier, r.adresse_chantier,
  r.date_visite, r.phase, r.date_creation, r.date_modification, r.id_utilisateur`;

async function handleGET(request) {
  const session = await getServerSession(authOptions);
  exigerCompteRapports(session);
  const userId = parseInt(session.user.id, 10);
  const entrepriseId = parseInt(session.user.entrepriseId, 10);

  if (!entrepriseId) {
    const rapports = await reportRepo.raw(
      `SELECT ${COLONNES_LISTE} FROM Rapport r WHERE r.id_utilisateur = ? ORDER BY r.date_creation DESC`,
      [userId]
    );
    return successResponse(rapports);
  }

  requireRole(session, DROITS.redigerRapport);
  const { searchParams } = new URL(request.url);
  const params = [entrepriseId, userId];
  let parChantier = '';
  if (searchParams.get('chantier')) {
    parChantier = ' AND r.id_chantier = ?';
    params.push(idChantier(searchParams.get('chantier')));
  }

  // Rapports de l'entreprise sur les chantiers visibles (chef : les siens), et ses propres rapports
  const rapports = await reportRepo.raw(
    `SELECT ${COLONNES_LISTE}, r.id_chantier, r.statut, r.commentaire_admin, r.date_validation,
       c.nom AS chantier_nom, u.prenom AS auteur_prenom, u.nom AS auteur_nom,
       v.prenom AS validateur_prenom, v.nom AS validateur_nom
     FROM Rapport r
     JOIN Utilisateur u ON u.id_utilisateur = r.id_utilisateur
     LEFT JOIN Chantier c ON c.id_chantier = r.id_chantier
     LEFT JOIN Utilisateur v ON v.id_utilisateur = r.id_validateur
     WHERE ((r.id_entreprise = ?${filtreChantiersVisibles(session, 'r.id_chantier')}) OR r.id_utilisateur = ?)${parChantier}
     ORDER BY r.date_creation DESC`,
    params
  );
  return successResponse(rapports);
}

async function handlePOST(request) {
  const session = await getServerSession(authOptions);
  exigerCompteRapports(session);
  const userId = parseInt(session.user.id, 10);
  const entrepriseId = parseInt(session.user.entrepriseId, 10);

  const body = await request.json().catch(() => ({}));
  if (!body.formulaire || typeof body.formulaire !== 'object') throw new ValidationError('Formulaire du rapport manquant');
  const formulaire = nettoyerFormulaire(body.formulaire);
  const manquants = champsManquants(formulaire);
  if (manquants.length) throw new ValidationError(`Champs obligatoires manquants : ${manquants.join(', ')}`);

  // Compte particulier : pas de chantier ni de validation, limite du plan gratuit
  if (!entrepriseId) {
    const limite = await checkLimiteParticulier(userId);
    if (limite.bloque) {
      return new Response(
        JSON.stringify({ success: false, paywall: limite.paywall ?? false, message: limite.message ?? 'Accès refusé' }),
        { status: 402, headers: { 'Content-Type': 'application/json' } }
      );
    }
    const rapport = await reportRepo.create({ id_utilisateur: userId, ...versColonnes(formulaire), statut: null });
    return createdResponse({ message: 'Rapport créé avec succès', id_rapport: rapport.id_rapport });
  }

  requireRole(session, DROITS.redigerRapport);
  const chantierId = idChantier(body.id_chantier);
  const chantier = await verifyChantierAcces(chantierId, session);
  const rapport = await reportRepo.create({
    id_utilisateur: userId,
    id_entreprise: entrepriseId,
    id_chantier: chantierId,
    ...versColonnes(formulaire, chantier.nom),
    statut: 'en_attente',
  });

  const valideurs = await valideursDuChantier(chantierId, entrepriseId, userId);
  const envois = await Promise.all(valideurs.map((v) => sendRapportAValiderEmail({
    to: v.email,
    nomDestinataire: nomComplet(v),
    nomChantier: chantier.nom,
    numeroRapport: formulaire.noRapport,
    auteur: nomComplet(session.user),
    chemin: `/reports/${rapport.id_rapport}`,
  })));

  return createdResponse({
    message: 'Rapport soumis à validation',
    id_rapport: rapport.id_rapport,
    valideurs: valideurs.length,
    valideurs_prevenus: envois.filter((e) => e.success).length,
  });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
