// Back-office : contrôle d'accès et actions sensibles sur les comptes, partagés par les routes /api/admin/*
import { getServerSession } from 'next-auth';
import { authOptions } from '../src/app/api/auth/[...nextauth]/options.js';
import { userRepo } from './repositories/user.repository.js';
import { AuthenticationError, AuthorizationError, ValidationError } from './errors/index.js';

/** Session d'un administrateur de la plateforme : 401 sans session, 403 pour un autre compte. */
export async function requireAdmin() {
  const session = await getServerSession(authOptions);
  // Un compte bloqué garde une session sans identité : traité comme non connecté
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');
  if (session.user.role !== 'admin') throw new AuthorizationError('Accès réservé aux administrateurs');
  return session;
}

/**
 * Compte visé par un blocage depuis le back-office (un compte n'est jamais supprimé).
 * Refusé : son propre compte et un autre administrateur de la plateforme (un compte admin
 * compromis ne doit pas pouvoir écarter les autres). Le seul admin d'une entreprise peut être
 * bloqué : c'est réversible.
 */
export async function compteModifiable(session, idCible, { action }) {
  if (parseInt(session.user.id, 10) === idCible) {
    throw new ValidationError(`Vous ne pouvez pas ${action} votre propre compte`);
  }
  const cible = await userRepo.findById(idCible);
  if (cible.id_role === 1) {
    throw new AuthorizationError('Un compte administrateur ne peut pas être bloqué depuis le back-office');
  }
  return cible;
}
