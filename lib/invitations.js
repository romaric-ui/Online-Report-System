import { sendInvitationEmail } from './email-service.js';

// Envoi de l'email d'une invitation d'entreprise : à la création (POST /api/invitations)
// et sur demande de l'admin (POST /api/invitations/[id]/renvoyer).

export const lienInvitation = (code) => `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/invitation/${code}`;

/**
 * Lit l'entreprise, le rôle, l'invitant et les chantiers confiés, puis envoie l'email.
 * Ne lève pas pour un échec d'envoi : renvoie true si l'email est parti.
 */
export async function envoyerEmailInvitation(db, idInvitation) {
  const [rows] = await db.query(
    `SELECT i.email, i.code_invitation, e.nom AS entreprise_nom,
            r.nom AS role_nom, r.description AS role_description,
            u.prenom AS invitant_prenom, u.nom AS invitant_nom
     FROM InvitationEntreprise i
     JOIN Entreprise e ON e.id_entreprise = i.id_entreprise
     JOIN RoleEntreprise r ON r.id_role_entreprise = i.role_attribue
     LEFT JOIN Utilisateur u ON u.id_utilisateur = i.invite_par
     WHERE i.id_invitation = ?
     LIMIT 1`,
    [idInvitation]
  );
  const inv = rows[0];
  if (!inv) return false;

  const [chantiers] = await db.query(
    `SELECT c.nom
     FROM InvitationChantier ic
     JOIN Chantier c ON c.id_chantier = ic.id_chantier
     WHERE ic.id_invitation = ?
     ORDER BY c.nom`,
    [idInvitation]
  );

  const envoi = await sendInvitationEmail(
    inv.email,
    inv.entreprise_nom || 'votre entreprise',
    inv.role_description || inv.role_nom,
    lienInvitation(inv.code_invitation),
    inv.invitant_prenom ? `${inv.invitant_prenom} ${inv.invitant_nom}` : 'Un administrateur',
    chantiers.map((c) => c.nom)
  );
  return Boolean(envoi?.success);
}
