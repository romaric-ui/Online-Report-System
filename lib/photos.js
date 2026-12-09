// Photos de chantier : taille et formats acceptés, droit de suppression. Sans dépendance serveur : la page
// vérifie le fichier choisi avant de l'envoyer et masque les actions refusées, l'API refait les contrôles
// (extension toujours déduite du type MIME, lib/fichiers.js).
import { aLeDroit } from './droits.js';

export const PHOTO_TAILLE_MAX = 15 * 1024 * 1024; // 15 Mo

export const PHOTO_TYPES_ACCEPTES = ['image/jpeg', 'image/png', 'image/webp'];

const enMo = (octets) => (octets / (1024 * 1024)).toLocaleString('fr-FR', { maximumFractionDigits: 1 });

/** Message d'erreur pour un fichier choisi (taille, format), ou '' s'il peut être envoyé. */
export function erreurPhoto(fichier) {
  if (!fichier) return '';
  if (!PHOTO_TYPES_ACCEPTES.includes(fichier.type)) return 'Format non accepté : JPG, PNG ou WebP.';
  if (fichier.size > PHOTO_TAILLE_MAX) {
    return `Photo trop volumineuse (${enMo(fichier.size)} Mo, ${enMo(PHOTO_TAILLE_MAX)} Mo maximum).`;
  }
  return '';
}

export const estValidee = (photo) => Boolean(photo?.validee_le);

/**
 * Suppression d'une photo : validée, l'administrateur seul (validerPhoto) ; sinon son auteur,
 * ou un rôle qui gère le chantier (admin, chef). Le chantier est vérifié à part (verifyChantierAcces).
 */
export function peutSupprimerPhoto(photo, session) {
  const role = session?.user?.roleEntreprise;
  if (estValidee(photo)) return aLeDroit(role, 'validerPhoto');
  if (aLeDroit(role, 'gererChantier')) return true;
  return aLeDroit(role, 'ajouterPhoto') && Number(photo?.prise_par) === Number(session?.user?.id);
}
