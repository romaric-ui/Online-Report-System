// Modification, statut et pauses d'un chantier (migration 027). Sans dépendance serveur : lu par l'API
// (/api/chantiers/[id], …/statut, …/pointage) et par l'en-tête du chantier.
import { ConflictError, ValidationError } from './errors/index.js';
import { jourLocal, jourDecale, estJourValide } from './dates.js';

// Motifs d'une pause (ENUM ChantierPause.motif, repris dans lib/enums.js)
export const MOTIFS_PAUSE = {
  intemperies: 'Intempéries',
  paiement_client: 'Attente de paiement du client',
  materiaux: 'Attente de matériaux',
  autorisation: 'Attente d’une autorisation',
  decision_client: 'Décision du client',
  autre: 'Autre',
};

// Actions sur le statut : statuts de départ, statut d'arrivée, droit nécessaire (lib/droits.js)
export const ACTIONS_STATUT = {
  demarrer:  { depuis: ['planifie'], vers: 'en_cours', droit: 'gererChantier', libelle: 'Démarrer le chantier' },
  pause:     { depuis: ['en_cours'], vers: 'en_pause', droit: 'gererChantier', libelle: 'Mettre en pause' },
  reprendre: { depuis: ['en_pause'], vers: 'en_cours', droit: 'gererChantier', libelle: 'Reprendre le chantier' },
  terminer:  { depuis: ['en_cours'], vers: 'termine', droit: 'gererChantier', libelle: 'Terminer le chantier' },
  annuler:   { depuis: ['planifie', 'en_cours', 'en_pause'], vers: 'annule', droit: 'annulerChantier', libelle: 'Annuler le chantier' },
  rouvrir:   { depuis: ['termine', 'annule'], vers: 'en_cours', droit: 'annulerChantier', libelle: 'Rouvrir le chantier' },
};

// Libellés de l'historique (ENUM ChantierHistorique.action)
export const LIBELLES_ACTIONS = {
  modification: 'Modification',
  demarrer: 'Démarrage',
  pause: 'Mise en pause',
  reprendre: 'Reprise',
  terminer: 'Fin du chantier',
  annuler: 'Annulation',
  rouvrir: 'Réouverture',
};

/** Actions proposées pour ce statut, parmi celles que le rôle a le droit de faire (`peut` : useDroits ou aLeDroit). */
export function actionsPossibles(statut, peut) {
  return Object.keys(ACTIONS_STATUT).filter((a) => ACTIONS_STATUT[a].depuis.includes(statut) && peut(ACTIONS_STATUT[a].droit));
}

/**
 * Terminé ou annulé, jusqu'à une réouverture par l'admin : la fiche du chantier n'est plus modifiable
 * et il n'a plus ni pointage ni nouvelle dépense (choix de l'utilisateur) ; les autres onglets restent ouverts.
 */
export const estClos = (statut) => statut === 'termine' || statut === 'annule';

/** 409 CHANTIER_CLOS pour un pointage ou une nouvelle dépense sur un chantier terminé ou annulé. */
export function exigerChantierOuvert(chantier, action) {
  if (!estClos(chantier.statut)) return;
  const etat = chantier.statut === 'termine' ? 'terminé' : 'annulé';
  throw new ConflictError(`Ce chantier est ${etat} : ${action}. L’administrateur peut le rouvrir.`, 'CHANTIER_CLOS');
}

// Champs de la fenêtre « Modifier le chantier », avec leur longueur maximale (colonnes de Chantier).
// Jamais par ce formulaire : l'avancement (calculé par les tâches), le budget (onglet Budget,
// réservé à gererBudget) et le statut (actions ci-dessus).
export const CHAMPS_MODIFIABLES = {
  nom: 255, reference: 50, description: 5000,
  client_nom: 255, client_telephone: 20, client_email: 255,
  adresse: 500, ville: 100, pays: 100,
  date_debut: 'date', date_fin_prevue: 'date',
};

export const LIBELLES_CHAMPS = {
  nom: 'Nature des travaux', reference: 'Référence', description: 'Précision',
  client_nom: 'Client', client_telephone: 'Téléphone du client', client_email: 'Email du client',
  adresse: 'Adresse', ville: 'Ville', pays: 'Pays',
  date_debut: 'Date de début', date_fin_prevue: 'Fin prévue', date_fin_reelle: 'Fin réelle',
  statut: 'Statut', motif_pause: 'Motif de la pause', reprise_prevue: 'Reprise prévue',
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Valeurs envoyées par « Modifier le chantier » : champs connus seulement, rognés, vides à NULL, bornés. */
export function lireModification(body = {}) {
  const donnees = {};
  for (const [champ, max] of Object.entries(CHAMPS_MODIFIABLES)) {
    if (body[champ] === undefined) continue;
    const valeur = body[champ] === null ? '' : String(body[champ]).trim();
    if (max === 'date') {
      if (valeur && !estJourValide(valeur)) throw new ValidationError(`${LIBELLES_CHAMPS[champ]} : date invalide`);
    } else if (valeur.length > max) {
      throw new ValidationError(`« ${LIBELLES_CHAMPS[champ]} » dépasse ${max} caractères`);
    }
    donnees[champ] = valeur || null;
  }
  if ('nom' in donnees && !donnees.nom) throw new ValidationError('La nature des travaux est requise');
  if (donnees.client_email && !EMAIL.test(donnees.client_email)) throw new ValidationError('Email du client invalide');
  return donnees;
}

// Valeur comparable : jour AAAA-MM-JJ pour une date (mysql2 renvoie un Date), texte, ou null
const comparable = (champ, v) => {
  if (v === null || v === undefined || v === '') return null;
  return champ.startsWith('date_') ? jourLocal(v) : String(v);
};

/** Champs réellement changés, pour l'historique : [{ champ, avant, apres }]. */
export function differences(actuel, donnees) {
  return Object.keys(donnees)
    .map((champ) => ({ champ, avant: comparable(champ, actuel[champ]), apres: comparable(champ, donnees[champ]) }))
    .filter((d) => d.avant !== d.apres);
}

/** Jours de pause : du début inclus à la reprise exclue (le jour de la reprise se travaille). */
export function jourEnPause(pauses, jour) {
  return pauses.some((p) => {
    const fin = p.fin ? jourLocal(p.fin) : null;
    return jourLocal(p.debut) <= jour && (!fin || jour < fin);
  });
}

/** Durée d'une pause en jours (jusqu'à aujourd'hui si elle n'est pas finie). */
export function dureePause(pause, aujourdhui = jourLocal()) {
  const fin = pause.fin ? jourLocal(pause.fin) : aujourdhui;
  const ecart = new Date(`${fin}T12:00:00`) - new Date(`${jourLocal(pause.debut)}T12:00:00`);
  return Math.max(0, Math.round(ecart / 86400000));
}

/** Mise en pause : motif de la liste, précision obligatoire pour « Autre », reprise prévue facultative et à venir. */
export function lirePause(body = {}, aujourdhui = jourLocal()) {
  const motif = body.motif ? String(body.motif) : '';
  if (!MOTIFS_PAUSE[motif]) throw new ValidationError('Choisissez le motif de la pause');
  const detail = typeof body.detail === 'string' ? body.detail.trim() : '';
  if (detail.length > 255) throw new ValidationError('La précision dépasse 255 caractères');
  if (motif === 'autre' && !detail) throw new ValidationError('Précisez le motif de la pause');
  const reprise = body.reprise_prevue ? String(body.reprise_prevue) : null;
  if (reprise && (!estJourValide(reprise) || reprise <= aujourdhui)) {
    throw new ValidationError('La reprise prévue doit être une date à venir');
  }
  return { motif, detail: detail || null, reprise_prevue: reprise };
}

/**
 * Effet d'une action sur le chantier : colonnes à mettre à jour (`maj`) et changements pour l'historique.
 * Démarrer avant la date prévue avance la date de début ; terminer remplit la fin réelle, rouvrir la vide.
 * Reprendre avec `decalerFin` repousse la fin prévue de la durée de la pause en cours (`pauseOuverte`).
 */
export function appliquerAction(chantier, action, { aujourdhui = jourLocal(), pauseOuverte = null, decalerFin = false } = {}) {
  const def = ACTIONS_STATUT[action];
  if (!def) throw new ValidationError('Action inconnue');
  if (!def.depuis.includes(chantier.statut)) {
    throw new ConflictError('Le statut du chantier a changé entre-temps : actualisez la page', 'STATUT_INCOMPATIBLE');
  }
  const maj = { statut: def.vers };
  const debut = chantier.date_debut ? jourLocal(chantier.date_debut) : null;
  if (action === 'demarrer' && (!debut || debut > aujourdhui)) maj.date_debut = aujourdhui;
  if (action === 'terminer') maj.date_fin_reelle = aujourdhui;
  if (action === 'rouvrir') maj.date_fin_reelle = null;
  if (action === 'reprendre' && decalerFin && pauseOuverte && chantier.date_fin_prevue) {
    const jours = dureePause(pauseOuverte, aujourdhui);
    if (jours > 0) maj.date_fin_prevue = jourDecale(jours, jourLocal(chantier.date_fin_prevue));
  }
  return { maj, changements: differences(chantier, maj) };
}

/** Numéro d'un chantier dans son entreprise, tel qu'affiché : CH-002 (l'adresse est /chantiers/2). */
export function libelleNumero(numero) {
  return numero ? `CH-${String(numero).padStart(3, '0')}` : '';
}
