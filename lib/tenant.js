import { AuthenticationError, AuthorizationError, ValidationError } from './errors/index.js';
import { chantierRepo } from './repositories/chantier.repository.js';

export function getTenantId(session) {
  if (!session?.user?.id) {
    throw new AuthenticationError('Non authentifié');
  }
  return session.user.entrepriseId || session.user.id_entreprise;
}

export function requireTenant(session) {
  const tenantId = getTenantId(session);
  if (!tenantId) {
    throw new AuthenticationError('Entreprise non trouvée pour cet utilisateur');
  }
  return tenantId;
}

/**
 * Vérifie que le membre connecté possède l'un des rôles entreprise autorisés.
 * Rôles : 1 = admin entreprise, 2 = chef de chantier, 3 = conducteur de travaux, 4 = ouvrier
 *
 * @param {object} session - Session NextAuth
 * @param {number[]} allowedRoles - Tableau des id_role_entreprise autorisés
 */
export function requireRole(session, allowedRoles) {
  const roleEntreprise = parseInt(session?.user?.roleEntreprise, 10);
  if (!roleEntreprise || !allowedRoles.includes(roleEntreprise)) {
    throw new AuthorizationError("Vous n'avez pas les droits pour cette action");
  }
}

/** Identifiant du chantier de l'URL (/api/chantiers/[id]/…), entier strictement positif. */
export async function parseChantierId(params) {
  const { id } = await params;
  const chantierId = parseInt(id, 10);
  if (!chantierId || chantierId <= 0) throw new ValidationError('ID chantier invalide');
  return chantierId;
}

/**
 * Charge le chantier et vérifie qu'il appartient à l'entreprise de la session.
 * Seule vérification d'appartenance d'un chantier pour les routes /api/chantiers/[id]/… :
 * 404 s'il n'existe pas, 403 s'il est à une autre entreprise.
 */
export async function verifyChantierEntreprise(chantierId, entrepriseId) {
  const chantier = await chantierRepo.findById(chantierId);
  if (parseInt(chantier.id_entreprise, 10) !== parseInt(entrepriseId, 10)) {
    throw new AuthorizationError('Non autorisé pour ce chantier');
  }
  return chantier;
}
