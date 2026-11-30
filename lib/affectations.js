import { jourLocal } from './dates.js';

// Périodes d'affectation d'un ouvrier à un chantier (table AffectationChantier : date_debut, date_fin
// facultative). Sans dépendance serveur : lu par l'API (pointage, équipe) et par les pages.
// Une date arrive en Date (mysql2), en chaîne ISO (JSON) ou en AAAA-MM-JJ : jourLocal les ramène au même format.

const debutDe = (a) => jourLocal(a.date_debut);
const finDe = (a) => (a.date_fin ? jourLocal(a.date_fin) : null);

/** Vrai si l'affectation couvre ce jour (AAAA-MM-JJ). */
export function couvre(affectation, jour) {
  const fin = finDe(affectation);
  return debutDe(affectation) <= jour && (!fin || fin >= jour);
}

/** Vrai si l'affectation est terminée avant ce jour (par défaut aujourd'hui). */
export function estTerminee(affectation, jour = jourLocal()) {
  const fin = finDe(affectation);
  return Boolean(fin) && fin < jour;
}

/**
 * Changement à faire pour qu'une des affectations couvre `jour`, quand aucune ne le couvre :
 * la dernière commencée avant ce jour voit sa fin repoussée à ce jour ; sinon (jour antérieur
 * à toutes), la première voit son début avancé. null si le jour est déjà couvert ou s'il n'y a
 * aucune affectation.
 */
export function extensionPourJour(affectations, jour) {
  if (!affectations.length || affectations.some((a) => couvre(a, jour))) return null;
  const triees = [...affectations].sort((a, b) => debutDe(a).localeCompare(debutDe(b)));
  const precedente = triees.filter((a) => debutDe(a) <= jour).pop();
  if (precedente) return { id_affectation: precedente.id_affectation, date_fin: jour };
  return { id_affectation: triees[0].id_affectation, date_debut: jour };
}

const fmtJour = (jour) => new Date(`${jour}T12:00:00`)
  .toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

/** « depuis le 3 nov. 2026 », « à partir du 2 déc. 2026 », « du 3 nov. 2026 au 30 nov. 2026 ». */
export function libellePeriode(affectation, aujourdhui = jourLocal()) {
  const debut = debutDe(affectation);
  const fin = finDe(affectation);
  if (fin) return `du ${fmtJour(debut)} au ${fmtJour(fin)}`;
  return debut > aujourdhui ? `à partir du ${fmtJour(debut)}` : `depuis le ${fmtJour(debut)}`;
}

/** Deux périodes [début, fin] (fin null = sans fin) qui se chevauchent. */
export function chevauche(debutA, finA, debutB, finB) {
  return debutA <= (finB || '9999-12-31') && debutB <= (finA || '9999-12-31');
}
