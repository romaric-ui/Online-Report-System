import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { depenseRepo } from '../../../../../../lib/repositories/depense.repository.js';
import { apiHandler, successResponse, createdResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../../lib/tenant.js';
import { valeurEnum } from '../../../../../../lib/enums.js';
import { DROITS } from '../../../../../../lib/droits.js';
import { exigerChantierOuvert } from '../../../../../../lib/chantier-statut.js';
import { AuthenticationError, NotFoundError, ValidationError } from '../../../../../../lib/errors/index.js';

function parsePositiveInt(value, fallback) {
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) || parsed <= 0 ? fallback : parsed;
}

async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  requireTenant(session);
  requireRole(session, DROITS.suivreBudget);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const { searchParams } = new URL(request.url);
  const page = parsePositiveInt(searchParams.get('page'), 1);
  const limit = parsePositiveInt(searchParams.get('limit'), 20);
  const categorie = searchParams.get('categorie') || undefined;
  const statut = searchParams.get('statut') || undefined;

  const depenses = await depenseRepo.findByChantier(chantierId, { page, limit, categorie, statut });
  return successResponse(depenses);
}

async function handlePOST(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  requireTenant(session);
  requireRole(session, DROITS.suivreBudget);
  const chantierId = await parseChantierId(params, session);
  const chantier = await verifyChantierAcces(chantierId, session);
  // Plus de nouvelle dépense une fois le chantier terminé ou annulé ; celles en attente restent à valider (PUT)
  exigerChantierOuvert(chantier, 'aucune nouvelle dépense possible');

  const body = await request.json();
  const { libelle, montant, date_depense, categorie, fournisseur, notes } = body;

  if (!libelle || !montant || !date_depense || !categorie) {
    throw new ValidationError('libelle, montant, date_depense et categorie sont requis');
  }
  valeurEnum('categorie_depense', categorie, { champ: 'categorie' });

  const depense = await depenseRepo.create({
    id_chantier: chantierId,
    libelle,
    montant: parseFloat(montant),
    date_depense,
    categorie,
    fournisseur: fournisseur || null,
    notes: notes || null,
    cree_par: parseInt(session.user.id, 10),
  });

  return createdResponse({ message: 'Dépense ajoutée avec succès', id_depense: depense.id_depense });
}

async function handlePUT(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  requireTenant(session);
  requireRole(session, DROITS.gererBudget);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const body = await request.json();
  const { id_depense, statut } = body;

  if (!id_depense) throw new ValidationError('id_depense est requis');
  if (!['validee', 'rejetee'].includes(statut)) {
    throw new ValidationError('statut doit être "validee" ou "rejetee"');
  }

  // La dépense doit être celle de ce chantier, sinon on validerait celle d'une autre entreprise
  const depense = await depenseRepo.findOneBy('id_depense = ? AND id_chantier = ?', [parseInt(id_depense, 10), chantierId]);
  if (!depense) throw new NotFoundError('Dépense introuvable');

  await depenseRepo.update(depense.id_depense, {
    statut,
    valide_par: parseInt(session.user.id, 10),
  });

  return successResponse({ message: 'Dépense mise à jour avec succès' });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
export const PUT = apiHandler(handlePUT);
