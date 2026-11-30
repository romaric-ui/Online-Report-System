import { invitationRepo } from '../../../../../lib/repositories/invitation.repository.js';
import { successResponse, errorResponse } from '../../../../../lib/api-response.js';
import { ValidationError, NotFoundError, AuthenticationError, ConflictError } from '../../../../../lib/errors/index.js';
import { connectDB } from '../../../../../lib/database.js';
import { validatePassword } from '../../../../../lib/security.js';
import { journaliser } from '../../../../../lib/journal-securite.js';
import { limiteAuxChantiersAffectes } from '../../../../../lib/droits.js';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/options';
import bcrypt from 'bcryptjs';

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

async function parseCode(params) {
  const resolved = await params;
  const code = resolved.code?.trim();
  if (!code) throw new ValidationError('Code invalide');
  return code;
}

// GET — infos publiques de l'invitation (pas d'auth requise)
async function handleGET(request, { params }) {
  const code = await parseCode(params);

  await invitationRepo.expire();
  const invitation = await invitationRepo.findByCode(code);
  if (!invitation) throw new NotFoundError('Invitation introuvable');
  if (invitation.statut === 'acceptee')  throw new ValidationError('Cette invitation a déjà été acceptée');
  if (invitation.statut === 'annulee')   throw new ValidationError('Cette invitation a été annulée');
  if (invitation.statut === 'expiree')   throw new ValidationError('Cette invitation a expiré');

  return successResponse({
    email:           invitation.email,
    entreprise_nom:  invitation.entreprise_nom,
    role_nom:        invitation.role_nom,
    role_description: invitation.role_description,
    date_expiration: invitation.date_expiration,
    chantiers:       await invitationRepo.nomsChantiers(invitation.id_invitation),
  });
}

// POST — accepter l'invitation
async function handlePOST(request, { params }) {
  const code = await parseCode(params);

  await invitationRepo.expire();
  const invitation = await invitationRepo.findByCode(code);
  if (!invitation) throw new NotFoundError('Invitation introuvable');
  if (invitation.statut !== 'en_attente') {
    throw new ValidationError(`Invitation ${invitation.statut} — impossible de l'accepter`);
  }
  if (new Date(invitation.date_expiration) < new Date()) {
    throw new ValidationError('Cette invitation a expiré');
  }

  const body = await request.json();
  const db   = await connectDB();
  // Écriture du compte, faite dans la même transaction que la consommation de l'invitation
  let enregistrer;
  let compteExistant = null; // compte connecté qui accepte (cas 1)

  if (body.compte_existant) {
    // ── Cas 1 : utilisateur connecté. Le compte vient de la session, jamais du client ──
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) throw new AuthenticationError("Connectez-vous pour accepter l'invitation");
    const userId = parseInt(session.user.id, 10);
    const [userRows] = await db.query(
      'SELECT id_utilisateur, email, id_entreprise FROM Utilisateur WHERE id_utilisateur = ? LIMIT 1',
      [userId]
    );
    if (!userRows.length) throw new NotFoundError('Utilisateur introuvable');
    if (userRows[0].email.toLowerCase() !== invitation.email.toLowerCase()) {
      throw new ValidationError('Cet email ne correspond pas à l\'invitation');
    }
    // Rejoindre une entreprise ferait quitter la sienne sans prévenir (et la laisserait parfois sans admin)
    if (userRows[0].id_entreprise) {
      throw new ConflictError(
        parseInt(userRows[0].id_entreprise, 10) === parseInt(invitation.id_entreprise, 10)
          ? 'Vous êtes déjà membre de cette entreprise'
          : 'Ce compte appartient déjà à une entreprise : demandez à son administrateur de vous en retirer'
      );
    }
    compteExistant = userId;
    enregistrer = (conn) => conn.query(
      'UPDATE Utilisateur SET id_entreprise = ?, id_role_entreprise = ? WHERE id_utilisateur = ? AND id_entreprise IS NULL',
      [invitation.id_entreprise, invitation.role_attribue, userId]
    );
  } else {
    // ── Cas 2 : créer un nouveau compte ──
    const { nom, prenom, mot_de_passe } = body;
    const email = body.email?.trim()?.toLowerCase();

    if (!nom || !prenom || !email || !mot_de_passe) {
      throw new ValidationError('nom, prenom, email et mot_de_passe sont requis');
    }
    if (email !== invitation.email.toLowerCase()) {
      throw new ValidationError('Cet email ne correspond pas à l\'invitation');
    }
    const passwordValidation = validatePassword(mot_de_passe);
    if (!passwordValidation.isValid) throw new ValidationError(passwordValidation.error);

    // Vérifier que l'email n'existe pas déjà
    const [existingRows] = await db.query(
      'SELECT id_utilisateur FROM Utilisateur WHERE email = ? LIMIT 1',
      [email]
    );
    if (existingRows.length) {
      throw new ValidationError('Un compte existe déjà avec cet email. Connectez-vous et acceptez l\'invitation.');
    }

    // Le lien d'invitation est arrivé à cette adresse : l'email est considéré comme vérifié
    const hash = await bcrypt.hash(passwordValidation.value, 12);
    enregistrer = (conn) => conn.query(
      `INSERT INTO Utilisateur (nom, prenom, email, mot_de_passe, id_entreprise, id_role_entreprise, id_role, email_verifie)
       VALUES (?, ?, ?, ?, ?, ?, 2, 1)`,
      [nom.trim(), prenom.trim(), email, hash, invitation.id_entreprise, invitation.role_attribue]
    );
  }

  // Une invitation ne sert qu'une fois : deux envois simultanés ne peuvent pas la consommer tous les deux
  const { userId, nbChantiers } = await invitationRepo.transaction(async (conn) => {
    const [consommee] = await conn.query(
      `UPDATE InvitationEntreprise SET statut = 'acceptee'
       WHERE id_invitation = ? AND statut = 'en_attente' AND date_expiration > NOW()`,
      [invitation.id_invitation]
    );
    if (consommee.affectedRows !== 1) throw new ConflictError("Cette invitation n'est plus valable");
    const [ecrit] = await enregistrer(conn);
    if (ecrit.affectedRows !== 1) throw new ConflictError('Ce compte a changé entre-temps : réessayez');
    const id = compteExistant ?? ecrit.insertId;

    // Chef de chantier : il reçoit tout de suite les chantiers choisis à l'invitation (encore dans l'entreprise)
    if (!limiteAuxChantiersAffectes(invitation.role_attribue)) return { userId: id, nbChantiers: 0 };
    const [affectes] = await conn.query(
      `INSERT IGNORE INTO ChantierMembre (id_chantier, id_utilisateur, affecte_par)
       SELECT ic.id_chantier, ?, ?
       FROM InvitationChantier ic
       JOIN Chantier c ON c.id_chantier = ic.id_chantier AND c.id_entreprise = ?
       WHERE ic.id_invitation = ?`,
      [id, invitation.invite_par, invitation.id_entreprise, invitation.id_invitation]
    );
    return { userId: id, nbChantiers: affectes.affectedRows || 0 };
  });
  await journaliser('invitation_acceptee', {
    request, userId, entrepriseId: invitation.id_entreprise,
    detail: `invitation ${invitation.id_invitation}${compteExistant ? ', compte existant' : ', nouveau compte'}`
      + (nbChantiers ? `, ${nbChantiers} chantier(s) affecté(s)` : ''),
  });

  return successResponse({ message: 'Invitation acceptée avec succès' });
}

export const GET  = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
