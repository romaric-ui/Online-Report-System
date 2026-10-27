// Sert les fichiers de chantier (photos, documents) rangés hors de public/.
// Les adresses « /uploads/chantiers/... » stockées en base arrivent ici via
// la réécriture de next.config. Accès réservé aux membres de l'entreprise du chantier.

import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/options';
import { chantierRepo } from '../../../../../lib/repositories/chantier.repository.js';
import { documentRepo } from '../../../../../lib/repositories/document.repository.js';
import { errorResponse } from '../../../../../lib/api-response.js';
import { requireTenant } from '../../../../../lib/tenant.js';
import { lireFichier } from '../../../../../lib/fichiers.js';
import { AuthenticationError, NotFoundError } from '../../../../../lib/errors/index.js';

async function verifierAccesChantier(chantierId, entrepriseId) {
  const chantier = await chantierRepo.findOneBy('id_chantier = ?', [chantierId]);
  // Même réponse que pour un fichier absent : on ne révèle pas l'existence des chantiers des autres
  if (!chantier || parseInt(chantier.id_entreprise, 10) !== parseInt(entrepriseId, 10)) {
    throw new NotFoundError('Fichier introuvable');
  }
}

export async function GET(request, { params }) {
  try {
    const { chemin = [] } = await params;

    // Seuls les fichiers de chantier passent par ici : chantiers/<id>/...
    const chantierId = parseInt(chemin[1], 10);
    if (chemin[0] !== 'chantiers' || !chantierId || String(chantierId) !== chemin[1] || chemin.length < 3) {
      throw new NotFoundError('Fichier introuvable');
    }

    const session = await getServerSession(authOptions);
    if (!session?.user?.id) throw new AuthenticationError('Non authentifié');
    await verifierAccesChantier(chantierId, requireTenant(session));

    // Documents : proposer le nom d'origine au téléchargement
    let nomTelechargement;
    if (chemin[2] === 'documents') {
      const doc = await documentRepo.findOneBy(
        'id_chantier = ? AND chemin_fichier = ?',
        [chantierId, `/uploads/${chemin.join('/')}`]
      );
      nomTelechargement = doc?.nom_original;
    }

    const { contenu, entetes } = await lireFichier(chemin, { nomTelechargement });
    return new Response(contenu, { status: 200, headers: entetes });
  } catch (error) {
    return errorResponse(error);
  }
}
