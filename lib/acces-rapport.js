// Accès à un rapport d'inspection (table Rapport) : seule règle, pour /api/reports/[id] et sa décision.
import { reportRepo } from './repositories/report.repository.js';
import { chantierRepo } from './repositories/chantier.repository.js';
import { aLeDroit, limiteAuxChantiersAffectes } from './droits.js';
import { peutVoirChantier } from './tenant.js';
import { AuthenticationError, AuthorizationError, NotFoundError } from './errors/index.js';

/**
 * Session autorisée à utiliser les rapports d'inspection : un compte connecté, particulier ou membre
 * d'une entreprise. L'administration de la plateforme n'en crée, n'en lit ni n'en valide aucun.
 */
export function exigerCompteRapports(session) {
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');
  if (session.user.role === 'admin') throw new AuthorizationError("Les rapports appartiennent aux comptes et aux entreprises, pas à l'administration");
  return parseInt(session.user.id, 10);
}

/**
 * Le compte de la session peut-il lire ce rapport ?
 * - son auteur, toujours ;
 * - un membre de la même entreprise qui a redigerRapport et voit le chantier du rapport
 *   (le chef de chantier : seulement sur ses chantiers ; un rapport sans chantier : admin et conducteur).
 * Ni un compte particulier sur le rapport d'un autre, ni l'administration de la plateforme.
 */
export async function peutVoirRapport(rapport, session) {
  const userId = parseInt(session?.user?.id, 10);
  if (parseInt(rapport.id_utilisateur, 10) === userId) return true;
  const entrepriseId = parseInt(session?.user?.entrepriseId, 10);
  if (!entrepriseId || parseInt(rapport.id_entreprise, 10) !== entrepriseId) return false;
  if (!aLeDroit(session.user.roleEntreprise, 'redigerRapport')) return false;
  if (!rapport.id_chantier) return !limiteAuxChantiersAffectes(session.user.roleEntreprise);
  const chantier = await chantierRepo.findOneBy('id_chantier = ?', [rapport.id_chantier]);
  return peutVoirChantier(chantier, session);
}

/** Rapport lisible par la session, sinon 404 (sans dire s'il existe). */
export async function rapportVisible(id, session) {
  const rapport = await reportRepo.findDetail(id);
  if (!rapport || !(await peutVoirRapport(rapport, session))) throw new NotFoundError('Rapport introuvable');
  return rapport;
}
