// Entrée du journal de chantier : une par jour et par chantier (clé unique en base).
// Sans dépendance serveur : la page lit METEOS pour sa liste.
import { ConflictError, ValidationError } from './errors/index.js';
import { jourLocal, estJourValide } from './dates.js';

export const METEOS = ['ensoleille', 'nuageux', 'pluie', 'orage', 'vent_fort'];

export const CHAMPS_TEXTE = ['resume', 'travaux_realises', 'problemes', 'decisions', 'observations'];

const LONGUEUR_MAX = { resume: 500, travaux_realises: 5000, problemes: 5000, decisions: 5000, observations: 5000 };
const LIBELLES = {
  resume: 'Résumé', travaux_realises: 'Travaux réalisés', problemes: 'Problèmes', decisions: 'Décisions', observations: 'Observations',
};

/**
 * Données d'une entrée à enregistrer. Date : jour valide, pas dans le futur (aujourd'hui par défaut).
 * Météo : valeur de METEOS ou vide. Textes : rognés, vides enregistrés à NULL, longueur bornée.
 */
export function lireEntree(body = {}) {
  const date = body.date_journal ? String(body.date_journal) : jourLocal();
  if (!estJourValide(date)) throw new ValidationError('Date invalide');
  if (date > jourLocal()) throw new ValidationError('Le journal ne peut pas être rempli pour un jour à venir');

  const meteo = body.meteo ? String(body.meteo) : null;
  if (meteo && !METEOS.includes(meteo)) throw new ValidationError('Météo inconnue');

  const entree = { date_journal: date, meteo };
  for (const champ of CHAMPS_TEXTE) {
    const texte = typeof body[champ] === 'string' ? body[champ].trim() : '';
    if (texte.length > LONGUEUR_MAX[champ]) {
      throw new ValidationError(`« ${LIBELLES[champ]} » dépasse ${LONGUEUR_MAX[champ]} caractères`);
    }
    entree[champ] = texte || null;
  }
  return entree;
}

/** 409 si le chantier a déjà une entrée ce jour-là (autre que celle qu'on modifie). */
export async function refuserJourDejaRempli(repo, chantierId, date, saufId = null) {
  const existante = await repo.findOneBy('id_chantier = ? AND date_journal = ?', [chantierId, date]);
  if (existante && Number(existante.id_journal) !== Number(saufId)) {
    throw new ConflictError('Ce jour a déjà une entrée dans le journal : complétez-la plutôt.', 'JOURNAL_EXISTANT');
  }
}
