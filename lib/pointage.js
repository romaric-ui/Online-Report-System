// Pointage d'un ouvrier sur plusieurs chantiers le même jour : il ne peut pas être à deux endroits à la fois.
// Ses plages horaires ne se chevauchent pas : pointé 08:00-15:00 sur un chantier, il arrive au plus tôt
// à 15:00 sur le suivant. Sans dépendance serveur : l'API refuse le chevauchement, la page l'affiche.
import { STATUTS_POINTAGE_AVEC_HEURES } from './enums.js';

const FIN_DE_JOURNEE = 24 * 60;

const minutes = (heure) => {
  const [h, m] = String(heure).split(':').map(Number);
  return h * 60 + m;
};

/**
 * Plage occupée par un pointage, en minutes depuis minuit : [arrivée, départ[.
 * Sans heure de départ, l'ouvrier est encore sur ce chantier jusqu'à la fin de la journée.
 * Null quand le pointage n'occupe aucune plage (absent, congé, ou heure d'arrivée non saisie).
 */
export function plage(pointage) {
  if (!pointage || !STATUTS_POINTAGE_AVEC_HEURES.includes(pointage.statut) || !pointage.heure_arrivee) return null;
  return [minutes(pointage.heure_arrivee), pointage.heure_depart ? minutes(pointage.heure_depart) : FIN_DE_JOURNEE];
}

/** Vrai si les deux pointages occupent l'ouvrier en même temps (08:00-15:00 et 15:00-18:00 ne se chevauchent pas). */
export function chevauchent(a, b) {
  const x = plage(a);
  const y = plage(b);
  return Boolean(x && y) && x[0] < y[1] && y[0] < x[1];
}

/** « 08:00-15:00 », ou « depuis 08:00 » sans heure de départ. */
export function libellePlage(pointage) {
  const arrivee = String(pointage.heure_arrivee || '').slice(0, 5);
  const depart = String(pointage.heure_depart || '').slice(0, 5);
  return depart ? `${arrivee}-${depart}` : `depuis ${arrivee}`;
}

/** Champs d'un pointage qui changent entre deux versions (pour l'historique ; heures comparées en HH:MM). */
export function champsModifies(avant, apres) {
  const heure = (h) => (h ? String(h).slice(0, 5) : null);
  const valeurs = (p) => ({
    heure_arrivee: heure(p.heure_arrivee), heure_depart: heure(p.heure_depart), statut: p.statut, note: p.note || null,
  });
  const a = valeurs(avant);
  const b = valeurs(apres);
  return Object.keys(a).filter((cle) => a[cle] !== b[cle]);
}
