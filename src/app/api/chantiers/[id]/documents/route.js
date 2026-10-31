import { getServerSession } from 'next-auth';
import path from 'path';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { enregistrerFichier, supprimerFichier, nomUnique } from '../../../../../../lib/fichiers.js';
import { documentRepo } from '../../../../../../lib/repositories/document.repository.js';
import { successResponse, createdResponse, errorResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierEntreprise, parseChantierId } from '../../../../../../lib/tenant.js';
import { DROITS } from '../../../../../../lib/droits.js';
import { AuthenticationError, AuthorizationError, ValidationError } from '../../../../../../lib/errors/index.js';

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 Mo

// Extension acceptée → types MIME cohérents avec elle (un « plan.pdf » envoyé en image/png est refusé)
const TYPES_PAR_EXTENSION = {
  pdf:  ['application/pdf'],
  doc:  ['application/msword'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip'],
  xls:  ['application/vnd.ms-excel'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip'],
  jpg:  ['image/jpeg', 'image/jpg'],
  jpeg: ['image/jpeg', 'image/jpg'],
  png:  ['image/png'],
  dwg:  ['application/acad', 'image/vnd.dwg', 'application/x-dwg', 'image/x-dwg'],
};
const ALLOWED_EXTENSIONS = new Set(Object.keys(TYPES_PAR_EXTENSION));
const IMAGES = new Set(['jpg', 'jpeg', 'png']);

// Type envoyé par le navigateur : vide ou générique quand il ne reconnaît pas le format (DWG, Office),
// toléré sauf pour les images, que tous les navigateurs typent.
function typeCoherent(ext, type) {
  if (!type || type === 'application/octet-stream') return !IMAGES.has(ext);
  return TYPES_PAR_EXTENSION[ext].includes(type.toLowerCase());
}

const CATEGORIES_VALIDES = new Set([
  'plan', 'contrat', 'devis', 'facture', 'permis',
  'pv_reception', 'rapport', 'autre',
]);

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

// ── GET ───────────────────────────────────────────────────────────────────────

async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  const chantierId = await parseChantierId(params);
  await verifyChantierEntreprise(chantierId, entrepriseId);

  const { searchParams } = new URL(request.url);
  const page      = Math.max(parseInt(searchParams.get('page')  || '1',  10), 1);
  const limit     = Math.min(parseInt(searchParams.get('limit') || '50', 10), 200);
  const categorie = searchParams.get('categorie') || undefined;

  const documents = await documentRepo.findByChantier(chantierId, { page, limit, categorie });
  const comptes   = await documentRepo.countByCategorie(chantierId);

  return successResponse({ documents, comptes });
}

// ── POST ──────────────────────────────────────────────────────────────────────

async function handlePOST(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererChantier);
  const chantierId = await parseChantierId(params);
  await verifyChantierEntreprise(chantierId, entrepriseId);

  const formData  = await request.formData();
  const file      = formData.get('file');
  const categorie = formData.get('categorie');
  const description = formData.get('description') || null;

  if (!file || typeof file === 'string') throw new ValidationError('Fichier requis');
  if (!categorie || !CATEGORIES_VALIDES.has(categorie)) {
    throw new ValidationError('Catégorie invalide');
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new ValidationError('Fichier trop volumineux (max 10 Mo)');
  }

  const ext = path.extname(file.name).slice(1).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new ValidationError(`Format non accepté. Formats valides : ${[...ALLOWED_EXTENSIONS].join(', ')}`);
  }
  if (!typeCoherent(ext, file.type)) {
    throw new ValidationError('Le type du fichier ne correspond pas à son extension');
  }

  // Stockage privé (hors public/), servi par /api/fichiers après contrôle d'accès
  const nomFichier    = nomUnique(ext);
  const cheminRelatif = await enregistrerFichier(
    ['chantiers', chantierId, 'documents'],
    nomFichier,
    Buffer.from(await file.arrayBuffer())
  );

  // Enregistrer en base
  const doc = await documentRepo.create({
    id_chantier:    chantierId,
    nom_fichier:    nomFichier,
    nom_original:   file.name,
    chemin_fichier: cheminRelatif,
    type_mime:      file.type || null,
    taille_fichier: file.size,
    categorie,
    description,
    version:        1,
    uploaded_by:    parseInt(session.user.id, 10),
  });

  return createdResponse({ id_document: doc.id_document, message: 'Document uploadé avec succès' });
}

// ── DELETE ────────────────────────────────────────────────────────────────────

async function handleDELETE(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererChantier);
  const chantierId = await parseChantierId(params);
  await verifyChantierEntreprise(chantierId, entrepriseId);

  const { searchParams } = new URL(request.url);
  const idDoc = parseInt(searchParams.get('id_document'), 10);
  if (!idDoc || Number.isNaN(idDoc)) throw new ValidationError('id_document manquant');

  const doc = await documentRepo.findById(idDoc);
  if (parseInt(doc.id_chantier, 10) !== chantierId) {
    throw new AuthorizationError('Non autorisé pour ce document');
  }

  // Supprimer le fichier physique (chemin contrôlé : aucune sortie du stockage possible)
  await supprimerFichier(doc.chemin_fichier);

  await documentRepo.delete(idDoc);
  return successResponse({ message: 'Document supprimé avec succès' });
}

export const GET    = apiHandler(handleGET);
export const POST   = apiHandler(handlePOST);
export const DELETE = apiHandler(handleDELETE);
