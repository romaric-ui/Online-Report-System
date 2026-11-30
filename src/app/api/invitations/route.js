import { getServerSession } from 'next-auth';
import { authOptions } from '../auth/[...nextauth]/options';
import { invitationRepo } from '../../../../lib/repositories/invitation.repository.js';
import { successResponse, createdResponse, errorResponse } from '../../../../lib/api-response.js';
import { requireTenant, requireRole } from '../../../../lib/tenant.js';
import { DROITS, limiteAuxChantiersAffectes } from '../../../../lib/droits.js';
import { validateId } from '../../../../lib/security.js';
import { sendInvitationEmail } from '../../../../lib/email-service.js';
import { AuthenticationError, ValidationError, ConflictError } from '../../../../lib/errors/index.js';
import { checkPlanLimit } from '../../../../lib/plan-guard.js';
import { connectDB } from '../../../../lib/database.js';
import { journaliser } from '../../../../lib/journal-securite.js';
import crypto from 'crypto';

const MAX_CHANTIERS = 100;

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

const lienInvitation = (code) => `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/invitation/${code}`;

// Chantiers confiés d'avance à un chef de chantier : copiés dans ChantierMembre quand il accepte.
// Les autres rôles voient déjà tous les chantiers de l'entreprise.
async function chantiersAConfier(db, valeur, roleId, entrepriseId) {
  if (valeur === undefined || valeur === null) return [];
  if (!Array.isArray(valeur)) throw new ValidationError('Liste de chantiers invalide');
  if (!valeur.length) return [];
  if (!limiteAuxChantiersAffectes(roleId)) {
    throw new ValidationError('Seul un chef de chantier reçoit des chantiers : les autres rôles les voient tous');
  }
  if (valeur.length > MAX_CHANTIERS) throw new ValidationError('Trop de chantiers sélectionnés');

  const ids = [...new Set(valeur.map((v) => {
    const id = validateId(v, 'ID chantier');
    if (!id.isValid) throw new ValidationError(id.error);
    return id.value;
  }))];
  const [rows] = await db.query(
    'SELECT id_chantier, nom FROM Chantier WHERE id_entreprise = ? AND id_chantier IN (?) ORDER BY nom',
    [entrepriseId, ids]
  );
  if (rows.length !== ids.length) throw new ValidationError('Chantier introuvable dans votre entreprise');
  return rows;
}

async function handleGET(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererEntreprise);
  await invitationRepo.expire();

  const { searchParams } = new URL(request.url);
  const statut = searchParams.get('statut') || null;

  const invitations = await invitationRepo.findByEntreprise(entrepriseId, { statut });
  // Le lien reste disponible tant que l'invitation est en attente (email non reçu, à renvoyer par WhatsApp)
  return successResponse(invitations.map(({ code_invitation, ...inv }) => ({
    ...inv,
    lien_invitation: inv.statut === 'en_attente' ? lienInvitation(code_invitation) : null,
  })));
}

async function handlePOST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererEntreprise);
  await checkPlanLimit(entrepriseId, 'utilisateur');
  const body = await request.json();
  const email = body.email?.trim()?.toLowerCase();
  if (!email) throw new ValidationError('Email requis');

  const id_role_entreprise = parseInt(body.id_role_entreprise, 10);
  if (!id_role_entreprise || Number.isNaN(id_role_entreprise)) {
    throw new ValidationError('Rôle requis');
  }

  const db = await connectDB();
  const eid = parseInt(entrepriseId, 10);

  // Vérifier que le rôle existe
  const [roleRows] = await db.query(
    'SELECT nom, description FROM RoleEntreprise WHERE id_role_entreprise = ? LIMIT 1',
    [id_role_entreprise]
  );
  if (!roleRows.length) throw new ValidationError('Rôle invalide');
  const role = roleRows[0];

  const chantiers = await chantiersAConfier(db, body.chantiers, id_role_entreprise, eid);

  // Vérifier que l'email n'est pas déjà membre
  const [memberRows] = await db.query(
    'SELECT id_utilisateur FROM Utilisateur WHERE email = ? AND id_entreprise = ? LIMIT 1',
    [email, eid]
  );
  if (memberRows.length) throw new ConflictError('Cet utilisateur est déjà membre de l\'entreprise');

  // Vérifier pas d'invitation en attente
  const existing = await invitationRepo.findByEmail(email, eid);
  if (existing) throw new ConflictError('Une invitation est déjà en attente pour cet email');

  // Nom entreprise
  const [entRows] = await db.query(
    'SELECT nom FROM Entreprise WHERE id_entreprise = ? LIMIT 1',
    [eid]
  );
  const entrepriseNom = entRows[0]?.nom || 'votre entreprise';

  // Générer le code
  const code = crypto.randomUUID().replace(/-/g, '');

  // Date expiration = +7 jours
  const dateExpiration = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const dateExpirationStr = dateExpiration.toISOString().slice(0, 19).replace('T', ' ');

  // L'invitation et ses chantiers sont écrits ensemble
  const invitation = await invitationRepo.transaction(async (conn) => {
    const creee = await invitationRepo.create({
      id_entreprise:   eid,
      email,
      role_attribue:   id_role_entreprise,
      code_invitation: code,
      invite_par:      parseInt(session.user.id, 10),
      statut:          'en_attente',
      date_expiration: dateExpirationStr,
    }, conn);
    if (chantiers.length) {
      await conn.query(
        'INSERT INTO InvitationChantier (id_invitation, id_chantier) VALUES ?',
        [chantiers.map((c) => [creee.id_invitation, c.id_chantier])]
      );
    }
    return creee;
  });

  const lien = lienInvitation(code);

  // Nom de l'invitant
  const [invitantRows] = await db.query(
    'SELECT nom, prenom FROM Utilisateur WHERE id_utilisateur = ? LIMIT 1',
    [parseInt(session.user.id, 10)]
  );
  const invitePar = invitantRows.length
    ? `${invitantRows[0].prenom} ${invitantRows[0].nom}`
    : 'Un administrateur';

  // L'invitation reste valable si l'email échoue : l'admin partage alors le lien lui-même
  const envoi = await sendInvitationEmail(
    email, entrepriseNom, role.description || role.nom, lien, invitePar, chantiers.map((c) => c.nom)
  );
  await journaliser('invitation_envoyee', {
    session, request,
    detail: `invitation ${invitation.id_invitation ?? ''}, rôle ${role.nom}`
      + (chantiers.length ? `, chantiers ${chantiers.map((c) => c.id_chantier).join(', ')}` : ''),
  });

  return createdResponse({
    id_invitation:   invitation.id_invitation,
    email,
    date_expiration: dateExpirationStr,
    lien_invitation: lien,
    email_envoye:    Boolean(envoi?.success),
    role_nom:        role.nom,
    entreprise_nom:  entrepriseNom,
    chantiers:       chantiers.map((c) => c.nom),
  });
}

export const GET  = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
