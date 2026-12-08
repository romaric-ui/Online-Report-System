// Rapport d'inspection (formulaire ReportForm, table Rapport) : passage du formulaire aux colonnes et retour.
// Sans dépendance serveur : lu par l'API (/api/reports) et par les pages (consultation, modification, PDF).
// Les champs sans colonne propre (maître d'ouvrage, type d'ouvrage, personne rencontrée…) sont gardés
// dans la colonne JSON `formulaire` (migration 023) : avant elle, ils étaient perdus à l'enregistrement.

// Champs texte du formulaire, gardés tels quels (longueur bornée)
const TEXTES = [
  'entreprise', 'phase', 'phaseBadge', 'noAffaire', 'noRapport', 'intervenant', 'dateIntervention',
  'proprietaire', 'maitreOuvrage', 'centreTravaux', 'adresseOuvrage', 'status',
  'objectifLimites', 'ouvrageConcerne', 'deroulementVisite', 'conclusion', 'personneRencontree', 'representantSgtec',
  'typeOuvrage', 'modeleMaison', 'nombreNiveaux', 'conducteurTravaux', 'noChantierDossier', 'entrepriseProjet',
  'noPlanLSAStandard', 'coverImageType',
];
const NOMBRES = ['coverImageWidth', 'coverImageHeight'];
const LIGNE_INVESTIGATION = ['chapitre', 'moyen', 'avis', 'commentaire'];
const LIGNE_AUTRE_POINT = ['chapitre', 'element', 'moyen', 'avis', 'commentaire'];

export const LONGUEUR_TEXTE = 20000;
export const LIGNES_MAX = 100;
// Photo de couverture et photos des tableaux : images PNG ou JPEG embarquées (pas de SVG, pas d'adresse)
const IMAGE = /^data:image\/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/;

export const PHASES_BADGE = { reserve: 'Réservé', observation: 'Avec observation' };

const texte = (v) => (v === undefined || v === null ? '' : String(v).slice(0, LONGUEUR_TEXTE));
const image = (v) => (typeof v === 'string' && IMAGE.test(v) ? v : '');
const nombre = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : undefined);

function ligne(brute, cles) {
  const l = {};
  for (const c of cles) l[c] = texte(brute?.[c]);
  const photo = image(brute?.photo);
  if (photo) Object.assign(l, { photo, photoWidth: nombre(brute.photoWidth), photoHeight: nombre(brute.photoHeight) });
  return l;
}

const lignes = (v, cles) => (Array.isArray(v) ? v.slice(0, LIGNES_MAX).map((l) => ligne(l, cles)) : []);
const remplie = (l) => Object.values(l).some((v) => v !== undefined && String(v).trim() !== '');

/** Formulaire reçu du navigateur, réduit aux champs connus (textes bornés, images PNG/JPEG seulement). */
export function nettoyerFormulaire(brut = {}) {
  const f = {};
  for (const c of TEXTES) f[c] = texte(brut[c]).trim();
  for (const c of NOMBRES) f[c] = nombre(brut[c]);
  f.intervenants = Array.isArray(brut.intervenants)
    ? brut.intervenants.slice(0, LIGNES_MAX).map((i) => texte(i).trim()).filter(Boolean)
    : [];
  if (!f.intervenant) f.intervenant = f.intervenants.join(', ');
  f.coverImage = image(brut.coverImage);
  f.investigationPoints = lignes(brut.investigationPoints, LIGNE_INVESTIGATION).filter(remplie);
  f.autresPoints = lignes(brut.autresPoints, LIGNE_AUTRE_POINT).filter(remplie);
  if (!PHASES_BADGE[f.phaseBadge]) f.phaseBadge = '';
  return f;
}

/** Champs obligatoires pour enregistrer un rapport. */
export function champsManquants(f) {
  const manquants = [];
  if (!f.noAffaire) manquants.push('N° d’affaire');
  if (!f.noRapport) manquants.push('N° de rapport');
  if (!f.proprietaire) manquants.push('Propriétaire');
  return manquants;
}

/**
 * Colonnes de la table Rapport pour un formulaire nettoyé. `nomChantier` : nom du chantier de l'entreprise
 * auquel le rapport est rattaché ; à défaut (particulier), le propriétaire, comme avant.
 */
export function versColonnes(f, nomChantier = null) {
  const { coverImage, investigationPoints, autresPoints, ...reste } = f;
  return {
    numero_affaire: f.noAffaire,
    numero_rapport: f.noRapport,
    nom_chantier: nomChantier || f.proprietaire,
    adresse_chantier: f.adresseOuvrage || null,
    date_visite: /^\d{4}-\d{2}-\d{2}$/.test(f.dateIntervention) ? f.dateIntervention : null,
    phase: f.phase || null,
    equipe_presente: f.intervenants.length ? JSON.stringify(f.intervenants) : null,
    objectifs_limites: f.objectifLimites || null,
    deroulement: f.deroulementVisite || null,
    investigation: investigationPoints.length ? JSON.stringify(investigationPoints) : null,
    autres_points: autresPoints.length ? JSON.stringify(autresPoints) : null,
    conclusion: f.conclusion || null,
    photo_couverture: coverImage || null,
    // Le reste du formulaire ; images et tableaux ont déjà leur colonne
    formulaire: JSON.stringify(reste),
  };
}

const json = (v, defaut) => {
  if (v === null || v === undefined || v === '') return defaut;
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return defaut; }
};
const jour = (d) => {
  if (!d) return '';
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d) && !d.includes('T')) return d.slice(0, 10);
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return '';
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

/**
 * Formulaire complet à partir d'une ligne Rapport : `formulaire` (migration 023), complété par les colonnes.
 * Un rapport antérieur à la migration n'a que ses colonnes : les autres champs restent vides.
 */
export function versFormulaire(r) {
  const extra = json(r.formulaire, {}) || {};
  const intervenants = json(r.equipe_presente, []);
  return {
    ...extra,
    noAffaire: r.numero_affaire || extra.noAffaire || '',
    noRapport: r.numero_rapport || extra.noRapport || '',
    proprietaire: extra.proprietaire || r.nom_chantier || '',
    adresseOuvrage: r.adresse_chantier || extra.adresseOuvrage || '',
    dateIntervention: jour(r.date_visite) || extra.dateIntervention || '',
    phase: r.phase || extra.phase || '',
    intervenants: Array.isArray(intervenants) ? intervenants : [],
    intervenant: extra.intervenant || (Array.isArray(intervenants) ? intervenants.join(', ') : ''),
    objectifLimites: r.objectifs_limites || '',
    deroulementVisite: r.deroulement || '',
    investigationPoints: json(r.investigation, []) || [],
    autresPoints: json(r.autres_points, []) || [],
    conclusion: r.conclusion || '',
    coverImage: r.photo_couverture || '',
  };
}
