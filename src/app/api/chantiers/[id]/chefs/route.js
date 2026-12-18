import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { chantierRepo } from '../../../../../../lib/repositories/chantier.repository.js';
import { apiHandler, successResponse, createdResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../../lib/tenant.js';
import { DROITS, aLeDroit, ROLES_LIMITES_AUX_CHANTIERS } from '../../../../../../lib/droits.js';
import { validateId } from '../../../../../../lib/security.js';
import { journaliser } from '../../../../../../lib/journal-securite.js';
import { AuthenticationError, ValidationError } from '../../../../../../lib/errors/index.js';

// Chefs de chantier et ouvriers affectés au chantier (table ChantierMembre). Seuls eux, parmi ces rôles,
// voient ce chantier ; l'admin de l'entreprise les affecte et les retire.
// Un compte à créer s'invite par POST /api/invitations avec ce chantier (table InvitationChantier).

async function contexte(request, params) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');
  const entrepriseId = parseInt(requireTenant(session), 10);
  const chantierId = await parseChantierId(params, session);
  return { session, entrepriseId, chantierId };
}

function idUtilisateur(valeur) {
  const v = validateId(valeur, 'ID utilisateur');
  if (!v.isValid) throw new ValidationError(v.error);
  return v.value;
}

async function handleGET(request, { params }) {
  const { session, entrepriseId, chantierId } = await contexte(request, params);
  await verifyChantierAcces(chantierId, session);

  const affectes = await chantierRepo.raw(
    `SELECT u.id_utilisateur, u.nom, u.prenom, u.email, u.id_role_entreprise
     FROM ChantierMembre cm
     JOIN Utilisateur u ON u.id_utilisateur = cm.id_utilisateur
     WHERE cm.id_chantier = ? AND u.id_entreprise = ? AND u.id_role_entreprise IN (?)
     ORDER BY u.nom, u.prenom`,
    [chantierId, entrepriseId, ROLES_LIMITES_AUX_CHANTIERS]
  );

  // Comptes que l'admin peut encore affecter, et comptes invités qui recevront ce chantier en acceptant
  let disponibles = [];
  let invites = [];
  if (aLeDroit(session.user.roleEntreprise, 'gererEntreprise')) {
    disponibles = await chantierRepo.raw(
      `SELECT u.id_utilisateur, u.nom, u.prenom, u.email, u.id_role_entreprise
       FROM Utilisateur u
       WHERE u.id_entreprise = ? AND u.id_role_entreprise IN (?) AND u.statut != 'bloque'
         AND u.id_utilisateur NOT IN (SELECT id_utilisateur FROM ChantierMembre WHERE id_chantier = ?)
       ORDER BY u.nom, u.prenom`,
      [entrepriseId, ROLES_LIMITES_AUX_CHANTIERS, chantierId]
    );
    invites = await chantierRepo.raw(
      `SELECT i.id_invitation, i.email, i.date_expiration, i.role_attribue AS id_role_entreprise
       FROM InvitationChantier ic
       JOIN InvitationEntreprise i ON i.id_invitation = ic.id_invitation
       WHERE ic.id_chantier = ? AND i.id_entreprise = ? AND i.statut = 'en_attente' AND i.date_expiration > NOW()
       ORDER BY i.created_at DESC`,
      [chantierId, entrepriseId]
    );
  }

  return successResponse({ affectes, disponibles, invites });
}

async function handlePOST(request, { params }) {
  const { session, entrepriseId, chantierId } = await contexte(request, params);
  requireRole(session, DROITS.gererEntreprise);
  await verifyChantierAcces(chantierId, session);

  const body = await request.json();
  const cible = idUtilisateur(body.id_utilisateur);

  // Le compte doit être un chef de chantier ou un ouvrier actif de la même entreprise
  const [membre] = await chantierRepo.raw(
    `SELECT id_utilisateur FROM Utilisateur
     WHERE id_utilisateur = ? AND id_entreprise = ? AND id_role_entreprise IN (?) AND statut != 'bloque'
     LIMIT 1`,
    [cible, entrepriseId, ROLES_LIMITES_AUX_CHANTIERS]
  );
  if (!membre) throw new ValidationError("Ce compte n'est ni un chef de chantier ni un ouvrier de votre entreprise");

  await chantierRepo.raw(
    'INSERT IGNORE INTO ChantierMembre (id_chantier, id_utilisateur, affecte_par) VALUES (?, ?, ?)',
    [chantierId, cible, parseInt(session.user.id, 10)]
  );
  await journaliser('chef_affecte', { session, request, cibleId: cible, detail: `chantier ${chantierId}` });
  return createdResponse({ message: 'Compte affecté au chantier' });
}

async function handleDELETE(request, { params }) {
  const { session, chantierId } = await contexte(request, params);
  requireRole(session, DROITS.gererEntreprise);
  await verifyChantierAcces(chantierId, session);

  const { searchParams } = new URL(request.url);
  const cible = idUtilisateur(searchParams.get('id_utilisateur'));
  await chantierRepo.raw(
    'DELETE FROM ChantierMembre WHERE id_chantier = ? AND id_utilisateur = ?',
    [chantierId, cible]
  );
  await journaliser('chef_retire', { session, request, cibleId: cible, detail: `chantier ${chantierId}` });
  return successResponse({ message: 'Compte retiré du chantier' });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
export const DELETE = apiHandler(handleDELETE);
