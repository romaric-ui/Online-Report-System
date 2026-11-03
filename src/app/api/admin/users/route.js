import { userRepo } from '../../../../../lib/repositories/user.repository.js';
import { successResponse, errorResponse } from '../../../../../lib/api-response.js';
import { AuthorizationError, ValidationError, ConflictError } from '../../../../../lib/errors/index.js';
import { validateEmail, validateName, validateId } from '../../../../../lib/security';
import { requireAdmin } from '../../../../../lib/admin.js';
import { journaliser } from '../../../../../lib/journal-securite.js';

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

async function handleGET() {
  await requireAdmin();
  const users = await userRepo.findAllWithRole({ page: 1, limit: 1000 });

  // Liste explicite : ni mot de passe chiffré ni code de vérification ne quittent le serveur
  const normalizedUsers = users.map((u) => ({
    id_utilisateur: u.id_utilisateur,
    nom: u.nom,
    prenom: u.prenom,
    email: u.email,
    telephone: u.telephone,
    provider: u.provider,
    id_entreprise: u.id_entreprise,
    email_verifie: !!u.email_verifie,
    date_creation: u.date_creation,
    derniere_connexion: u.derniere_connexion,
    role: u.nom_role === 'Administrateur' ? 'admin' : 'user',
    status: u.statut === 'bloque' ? 'blocked' : 'active'
  }));

  return successResponse(normalizedUsers);
}

async function handlePUT(request) {
  const session = await requireAdmin();
  const body = await request.json();
  const { id, nom, prenom, email } = body;

  const idValidation = validateId(id, 'ID utilisateur');
  if (!idValidation.isValid) {
    throw new ValidationError(idValidation.error);
  }

  const updates = {};

  if (nom !== undefined) {
    const nomValidation = validateName(nom, 'Nom');
    if (!nomValidation.isValid) {
      throw new ValidationError(nomValidation.error);
    }
    updates.nom = nomValidation.value;
  }

  if (prenom !== undefined) {
    const prenomValidation = validateName(prenom, 'Prénom');
    if (!prenomValidation.isValid) {
      throw new ValidationError(prenomValidation.error);
    }
    updates.prenom = prenomValidation.value;
  }

  if (email !== undefined) {
    const emailValidation = validateEmail(email);
    if (!emailValidation.isValid) {
      throw new ValidationError(emailValidation.error);
    }
    const duplicate = await userRepo.findByEmail(emailValidation.value);
    if (duplicate && duplicate.id_utilisateur !== idValidation.value) {
      throw new ConflictError('Cet email est déjà utilisé');
    }
    updates.email = emailValidation.value;
  }

  if (Object.keys(updates).length === 0) {
    throw new ValidationError('Aucune donnée à modifier');
  }

  // Changer l'email d'un autre administrateur permettrait de réinitialiser son mot de passe
  const cible = await userRepo.findById(idValidation.value);
  if (cible.id_role === 1 && parseInt(session.user.id, 10) !== idValidation.value) {
    throw new AuthorizationError('Un autre compte administrateur ne peut pas être modifié depuis le back-office');
  }
  await userRepo.update(idValidation.value, updates);
  // Champs modifiés seulement, sans leur valeur (pas d'email dans le journal)
  await journaliser('compte_modifie_admin', {
    session, request, cibleId: idValidation.value, detail: Object.keys(updates).join(', '),
  });

  return successResponse({ message: 'Utilisateur modifié avec succès' });
}

export const GET = apiHandler(handleGET);
export const PUT = apiHandler(handlePUT);
