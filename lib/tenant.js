import { AuthenticationError, AuthorizationError, NotFoundError, ValidationError } from './errors/index.js';
import { chantierRepo } from './repositories/chantier.repository.js';
import { limiteAuxChantiersAffectes } from './droits.js';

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

/**
 * Chantier de l'URL (/api/chantiers/[n]/…, comme la page /chantiers/[n]) : `n` est le numéro du
 * chantier dans l'entreprise de la session (CH-002), jamais l'identifiant interne. Renvoie
 * l'identifiant interne (id_chantier), seul utilisé ensuite dans le SQL ; 404 si l'entreprise n'a
 * pas ce numéro. Les routes appellent ensuite verifyChantierAcces (affectation du chef).
 */
export async function parseChantierId(params, session) {
  const { id } = await params;
  const numero = /^\d{1,9}$/.test(String(id)) ? parseInt(id, 10) : 0;
  if (!numero) throw new ValidationError('Numéro de chantier invalide');
  const chantierId = await chantierRepo.idParNumero(requireTenant(session), numero);
  if (!chantierId) throw new NotFoundError('Chantier introuvable');
  return chantierId;
}

/**
 * Charge le chantier et vérifie qu'il appartient à l'entreprise donnée :
 * 404 s'il n'existe pas, 403 s'il est à une autre entreprise.
 * Ne regarde pas l'affectation : les routes appellent verifyChantierAcces.
 */
export async function verifyChantierEntreprise(chantierId, entrepriseId) {
  const chantier = await chantierRepo.findById(chantierId);
  if (parseInt(chantier.id_entreprise, 10) !== parseInt(entrepriseId, 10)) {
    throw new AuthorizationError('Non autorisé pour ce chantier');
  }
  return chantier;
}

/** Le compte figure-t-il parmi les membres affectés au chantier (table ChantierMembre) ? */
export async function estMembreChantier(chantierId, userId) {
  const lignes = await chantierRepo.raw(
    'SELECT 1 FROM ChantierMembre WHERE id_chantier = ? AND id_utilisateur = ? LIMIT 1',
    [parseInt(chantierId, 10), parseInt(userId, 10)]
  );
  return lignes.length > 0;
}

/**
 * Seule vérification d'accès à un chantier pour les routes /api/chantiers/[id]/… :
 * 404 s'il n'existe pas, 403 s'il est à une autre entreprise ou, pour un chef de chantier,
 * s'il ne lui est pas affecté.
 */
export async function verifyChantierAcces(chantierId, session) {
  const chantier = await verifyChantierEntreprise(chantierId, requireTenant(session));
  if (limiteAuxChantiersAffectes(session.user.roleEntreprise)
    && !(await estMembreChantier(chantierId, session.user.id))) {
    throw new AuthorizationError("Ce chantier ne vous est pas affecté");
  }
  return chantier;
}

/** Même contrôle, sans erreur : pour les routes qui répondent 404 dans tous les cas (fichiers, export). */
export async function peutVoirChantier(chantier, session) {
  if (!chantier || parseInt(chantier.id_entreprise, 10) !== parseInt(session?.user?.entrepriseId, 10)) return false;
  if (!limiteAuxChantiersAffectes(session.user.roleEntreprise)) return true;
  return estMembreChantier(chantier.id_chantier, session.user.id);
}

/**
 * Condition SQL qui restreint une requête aux chantiers visibles par la session :
 * vide pour les rôles qui voient toute l'entreprise, sinon « AND <colonne> IN (chantiers affectés) ».
 * À ajouter après la condition sur l'entreprise. L'identifiant du compte est inséré tel quel :
 * il vient de la session et est vérifié entier, jamais du client.
 */
export function filtreChantiersVisibles(session, colonne = 'id_chantier') {
  if (!limiteAuxChantiersAffectes(session?.user?.roleEntreprise)) return '';
  const userId = Number(session.user.id);
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new AuthenticationError('Non authentifié');
  return ` AND ${colonne} IN (SELECT id_chantier FROM ChantierMembre WHERE id_utilisateur = ${userId})`;
}
