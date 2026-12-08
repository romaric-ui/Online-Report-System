import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { chantierRepo } from '../../../../../../lib/repositories/chantier.repository.js';
import { apiHandler, successResponse, createdResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../../lib/tenant.js';
import { DROITS, ROLES_LIMITES_AUX_CHANTIERS } from '../../../../../../lib/droits.js';
import {
  donneesRapport, lirePeriode, lireSections, lireJson, libellePeriodeRapport, nomComplet,
} from '../../../../../../lib/rapport-chantier.js';
import { sendRapportAValiderEmail } from '../../../../../../lib/email-service.js';
import { AuthenticationError } from '../../../../../../lib/errors/index.js';

// Rapports de chantier soumis (table RapportChantier, migration 022).
// GET : liste du chantier, sans le contenu. POST : génère le rapport de la période et le soumet à validation.

async function contexte(params) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');
  const entrepriseId = parseInt(requireTenant(session), 10);
  requireRole(session, DROITS.redigerRapport);
  const chantierId = await parseChantierId(params);
  const chantier = await verifyChantierAcces(chantierId, session);
  return { session, entrepriseId, chantierId, chantier };
}

async function handleGET(request, { params }) {
  const { chantierId } = await contexte(params);

  const rapports = await chantierRepo.raw(
    `SELECT r.id_rapport_chantier, r.date_debut, r.date_fin, r.sections, r.statut, r.commentaire,
       r.date_decision, r.created_at, r.id_auteur, r.id_validateur,
       a.prenom AS auteur_prenom, a.nom AS auteur_nom,
       v.prenom AS validateur_prenom, v.nom AS validateur_nom
     FROM RapportChantier r
     LEFT JOIN Utilisateur a ON a.id_utilisateur = r.id_auteur
     LEFT JOIN Utilisateur v ON v.id_utilisateur = r.id_validateur
     WHERE r.id_chantier = ?
     ORDER BY r.created_at DESC, r.id_rapport_chantier DESC`,
    [chantierId]
  );

  return successResponse(rapports.map((r) => ({ ...r, sections: lireJson(r.sections) || [] })));
}

async function handlePOST(request, { params }) {
  const { session, entrepriseId, chantierId, chantier } = await contexte(params);
  const body = await request.json().catch(() => ({}));
  const periode = lirePeriode(body.date_debut, body.date_fin);
  const sections = lireSections(body.sections, session.user.roleEntreprise);

  // Le contenu est relu ici, jamais pris dans la requête : c'est lui qui sera validé
  const contenu = await donneesRapport(chantier, periode, sections);
  const auteurId = parseInt(session.user.id, 10);
  const resultat = await chantierRepo.raw(
    `INSERT INTO RapportChantier (id_chantier, id_auteur, date_debut, date_fin, sections, contenu, statut)
     VALUES (?, ?, ?, ?, ?, ?, 'en_attente')`,
    [chantierId, auteurId, periode.dateDebut, periode.dateFin, JSON.stringify(sections), JSON.stringify(contenu)]
  );

  // Ceux qui peuvent valider : admins de l'entreprise, chefs affectés à ce chantier ; pas l'auteur
  const valideurs = await chantierRepo.raw(
    `SELECT u.email, u.prenom, u.nom
     FROM Utilisateur u
     WHERE u.id_entreprise = ? AND u.statut != 'bloque' AND u.id_utilisateur != ?
       AND u.id_role_entreprise IN (?)
       AND (u.id_role_entreprise NOT IN (?)
         OR u.id_utilisateur IN (SELECT id_utilisateur FROM ChantierMembre WHERE id_chantier = ?))`,
    [entrepriseId, auteurId, DROITS.validerRapport, ROLES_LIMITES_AUX_CHANTIERS, chantierId]
  );
  const envois = await Promise.all(valideurs.map((v) => sendRapportAValiderEmail({
    to: v.email,
    nomDestinataire: nomComplet(v),
    nomChantier: chantier.nom,
    periode: libellePeriodeRapport(periode.dateDebut, periode.dateFin),
    auteur: nomComplet(session.user),
    chemin: `/chantiers/${chantierId}/rapport-auto`,
  })));

  return createdResponse({
    message: 'Rapport soumis à validation',
    id_rapport_chantier: resultat.insertId,
    valideurs_prevenus: envois.filter((e) => e.success).length,
    valideurs: valideurs.length,
  });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
