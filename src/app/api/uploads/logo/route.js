import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/options';
import { successResponse, errorResponse } from '../../../../../lib/api-response.js';
import { requireTenant, requireRole } from '../../../../../lib/tenant.js';
import { DROITS } from '../../../../../lib/droits.js';
import { connectDB } from '../../../../../lib/database.js';
import { AuthenticationError, ValidationError } from '../../../../../lib/errors/index.js';
import { writeFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { extensionImage } from '../../../../../lib/fichiers.js';

const apiHandler = (handler) => async (request, context) => {
  try { return await handler(request, context); }
  catch (error) { return errorResponse(error, request); }
};

async function handlePOST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');
  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererEntreprise);

  const formData = await request.formData();
  const file = formData.get('logo');

  if (!file) throw new ValidationError('Aucun fichier fourni');

  // SVG refusé : il peut contenir du script et ce dossier est public
  const ext = extensionImage(file.type);
  if (file.size > 2 * 1024 * 1024) {
    throw new ValidationError('Taille max : 2 Mo');
  }

  const filename = `logo_${entrepriseId}_${Date.now()}.${ext}`;
  const uploadDir = join(process.cwd(), 'public', 'uploads', 'logos');

  await mkdir(uploadDir, { recursive: true });
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(join(uploadDir, filename), buffer);

  const logo_url = `/uploads/logos/${filename}`;
  const db = await connectDB();
  await db.query(`UPDATE Entreprise SET logo_url = ? WHERE id_entreprise = ?`, [logo_url, entrepriseId]);

  return successResponse({ logo_url });
}

export const POST = apiHandler(handlePOST);