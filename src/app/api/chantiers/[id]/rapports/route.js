import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { chantierRepo } from '../../../../../../lib/repositories/chantier.repository.js';
import { apiHandler, successResponse, createdResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../../lib/tenant.js';
import { DROITS, aLeDroit } from '../../../../../../lib/droits.js';
import {
  donneesRapport, lirePeriode, lireSections, lireJson, libellePeriodeRapport, nomComplet, valideursDuChantier,
} from '../../../../../../lib/rapport-chantier.js';
import { sendRapportAValiderEmail } from '../../../../../../lib/email-service.js';
import { AuthenticationError } from '../../../../../../lib/errors/index.js';

// Rapports de chantier soumis (table RapportChantier, migration 022).
// GET : liste du chantier, sans le contenu. POST : génère le rapport de la période et le soumet à validation ;
// celui de l'administrateur est validé dès sa soumission (rapportValideASoumission), sans email.

async function contexte(params) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');
  const entrepriseId = parseInt(requireTenant(session), 10);
  requireRole(session, DROITS.redigerRapport);
  const chantierId = await parseChantierId(params, session);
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
  const valideDirect = aLeDroit(session.user.roleEntreprise, 'rapportValideASoumission');
  const resultat = await chantierRepo.raw(
    `INSERT INTO RapportChantier (id_chantier, id_auteur, date_debut, date_fin, sections, contenu, statut, id_validateur, date_decision)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ${valideDirect ? 'NOW()' : 'NULL'})`,
    [chantierId, auteurId, periode.dateDebut, periode.dateFin, JSON.stringify(sections), JSON.stringify(contenu),
      valideDirect ? 'valide' : 'en_attente', valideDirect ? auteurId : null]
  );

  if (valideDirect) {
    return createdResponse({
      message: 'Rapport validé', id_rapport_chantier: resultat.insertId, statut: 'valide', valideurs_prevenus: 0, valideurs: 0,
    });
  }

  // Ceux qui peuvent valider : admins de l'entreprise, chefs affectés à ce chantier ; pas l'auteur
  const valideurs = await valideursDuChantier(chantierId, entrepriseId, auteurId);
  const envois = await Promise.all(valideurs.map((v) => sendRapportAValiderEmail({
    to: v.email,
    nomDestinataire: nomComplet(v),
    nomChantier: chantier.nom,
    periode: libellePeriodeRapport(periode.dateDebut, periode.dateFin),
    auteur: nomComplet(session.user),
    chemin: `/chantiers/${chantier.numero}/rapport-auto`,
  })));

  return createdResponse({
    message: 'Rapport soumis à validation',
    id_rapport_chantier: resultat.insertId,
    statut: 'en_attente',
    valideurs_prevenus: envois.filter((e) => e.success).length,
    valideurs: valideurs.length,
  });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
