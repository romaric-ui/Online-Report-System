// Back-office : contrôle d'accès et actions sensibles sur les comptes, partagés par les routes /api/admin/*
import { getServerSession } from 'next-auth';
import { authOptions } from '../src/app/api/auth/[...nextauth]/options.js';
import { userRepo } from './repositories/user.repository.js';
import { AuthenticationError, AuthorizationError, ConflictError, ValidationError } from './errors/index.js';

/** Session d'un administrateur de la plateforme : 401 sans session, 403 pour un autre compte. */
export async function requireAdmin() {
  const session = await getServerSession(authOptions);
  // Un compte bloqué garde une session sans identité : traité comme non connecté
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');
  if (session.user.role !== 'admin') throw new AuthorizationError('Accès réservé aux administrateurs');
  return session;
}

/**
 * Compte visé par un blocage ou une suppression depuis le back-office.
 * Refusé : son propre compte, un autre administrateur de la plateforme (un compte admin
 * compromis ne doit pas pouvoir écarter les autres), et, pour une suppression, le seul admin
 * d'une entreprise (elle ne pourrait plus gérer son équipe ni son abonnement). Le bloquer reste
 * possible : c'est réversible.
 */
export async function compteModifiable(session, idCible, { action }) {
  if (parseInt(session.user.id, 10) === idCible) {
    throw new ValidationError(`Vous ne pouvez pas ${action} votre propre compte`);
  }
  const cible = await userRepo.findById(idCible);
  if (cible.id_role === 1) {
    throw new AuthorizationError(`Un compte administrateur ne peut pas être ${action === 'bloquer' ? 'bloqué' : 'supprimé'} depuis le back-office`);
  }
  if (action === 'supprimer' && cible.id_entreprise && parseInt(cible.id_role_entreprise, 10) === 1) {
    const [{ autres }] = await userRepo.raw(
      `SELECT COUNT(*) AS autres FROM Utilisateur
       WHERE id_entreprise = ? AND id_role_entreprise = 1 AND id_utilisateur != ? AND statut != 'bloque'`,
      [cible.id_entreprise, idCible]
    );
    if (Number(autres) === 0) {
      throw new ConflictError(
        `Seul administrateur de son entreprise : nommez d'abord un autre administrateur avant de ${action} ce compte`
      );
    }
  }
  return cible;
}
