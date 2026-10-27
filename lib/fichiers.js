// Stockage des fichiers envoyés par les utilisateurs.
//
// Les fichiers de chantier (photos, documents) sont rangés HORS de public/,
// dans STORAGE_ROOT, et ne sont servis que par /api/fichiers/[...chemin], qui
// vérifie la session et l'entreprise. En base, leur adresse garde la forme
// historique « /uploads/chantiers/... » : next.config la redirige vers la route.

import { mkdir, writeFile, unlink, readFile, stat } from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';
import { ValidationError, NotFoundError } from './errors/index.js';

export const STORAGE_ROOT = path.resolve(
  process.env.UPLOADS_DIR || path.join(process.cwd(), 'storage', 'uploads')
);

const PREFIXE_URL = '/uploads/';

// Extension → type MIME servi. Seules ces extensions sont enregistrées et servies.
export const TYPES_PAR_EXTENSION = {
  jpg:  'image/jpeg',
  jpeg: 'image/jpeg',
  png:  'image/png',
  webp: 'image/webp',
  pdf:  'application/pdf',
  doc:  'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls:  'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  dwg:  'application/acad',
};

// Types d'image acceptés → extension enregistrée (jamais déduite du nom envoyé)
const EXTENSION_PAR_TYPE_IMAGE = {
  'image/jpeg': 'jpg',
  'image/jpg':  'jpg',
  'image/png':  'png',
  'image/webp': 'webp',
};

// S'affichent dans le navigateur ; tout le reste est proposé au téléchargement
const AFFICHABLES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

const SEGMENT_VALIDE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/** Extension sûre pour une image, d'après son type MIME. */
export function extensionImage(typeMime) {
  const ext = EXTENSION_PAR_TYPE_IMAGE[(typeMime || '').toLowerCase()];
  if (!ext) throw new ValidationError('Format d\'image non accepté (JPG, PNG ou WebP)');
  return ext;
}

/** Nom de fichier unique et non devinable : <horodatage>_<aléa>.<ext> */
export function nomUnique(ext) {
  const alea = randomUUID().replace(/-/g, '').slice(0, 16);
  return `${Date.now()}_${alea}.${ext}`;
}

function verifierSegments(segments) {
  if (!segments.length || segments.some((s) => !SEGMENT_VALIDE.test(s) || s.includes('..'))) {
    throw new NotFoundError('Fichier introuvable');
  }
}

/** Chemin disque d'un fichier à partir de ses segments (chantiers/12/documents/x.pdf). */
export function cheminDisque(segments) {
  verifierSegments(segments);
  const complet = path.resolve(STORAGE_ROOT, ...segments);
  if (!complet.startsWith(STORAGE_ROOT + path.sep)) {
    throw new NotFoundError('Fichier introuvable');
  }
  return complet;
}

/** Segments d'une adresse stockée en base (« /uploads/chantiers/12/x.jpg »). */
export function segmentsDepuisUrl(url) {
  if (typeof url !== 'string' || !url.startsWith(PREFIXE_URL)) return null;
  return url.slice(PREFIXE_URL.length).split('/');
}

/**
 * Enregistre un fichier dans le stockage privé.
 * @param {string[]} dossier - ex. ['chantiers', '12', 'documents']
 * @returns {Promise<string>} adresse à stocker en base (« /uploads/... »)
 */
export async function enregistrerFichier(dossier, nomFichier, buffer) {
  const segments = [...dossier.map(String), nomFichier];
  const complet = cheminDisque(segments);
  await mkdir(path.dirname(complet), { recursive: true });
  await writeFile(complet, buffer);
  return PREFIXE_URL + segments.join('/');
}

/** Supprime le fichier correspondant à une adresse stockée en base (sans erreur s'il manque). */
export async function supprimerFichier(url) {
  const segments = segmentsDepuisUrl(url);
  if (!segments) return;
  try {
    await unlink(cheminDisque(segments));
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof NotFoundError)) throw error;
  }
}

/** Lit un fichier du stockage privé et prépare les en-têtes de réponse. */
export async function lireFichier(segments, { nomTelechargement } = {}) {
  const complet = cheminDisque(segments);
  const ext = path.extname(complet).slice(1).toLowerCase();
  const type = TYPES_PAR_EXTENSION[ext];
  if (!type) throw new NotFoundError('Fichier introuvable');

  let infos;
  try {
    infos = await stat(complet);
  } catch {
    throw new NotFoundError('Fichier introuvable');
  }
  if (!infos.isFile()) throw new NotFoundError('Fichier introuvable');

  const contenu = await readFile(complet);
  const nom = (nomTelechargement || path.basename(complet)).replace(/["\\\r\n]/g, '_');
  const disposition = AFFICHABLES.has(type) ? 'inline' : 'attachment';

  const entetes = {
    'Content-Type': type,
    'Content-Length': String(infos.size),
    'Content-Disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(nom)}`,
    // Réservé à l'utilisateur connecté : pas de cache partagé
    'Cache-Control': 'private, max-age=300',
    'X-Content-Type-Options': 'nosniff',
  };
  // Même ouvert directement, une image ne peut exécuter aucun script.
  // (Pas pour les PDF : Chrome refuse de les afficher dans un document « sandbox »,
  // et son lecteur PDF est de toute façon isolé.)
  if (type !== 'application/pdf') {
    entetes['Content-Security-Policy'] = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox";
  }

  return { contenu, entetes };
}
