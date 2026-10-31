import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { pointageRepo } from '../../../../../../lib/repositories/pointage.repository.js';
import { ouvrierRepo } from '../../../../../../lib/repositories/ouvrier.repository.js';
import { apiHandler, successResponse, createdResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierEntreprise, parseChantierId } from '../../../../../../lib/tenant.js';
import { valeurEnum } from '../../../../../../lib/enums.js';
import { DROITS } from '../../../../../../lib/droits.js';
import { AuthenticationError, AuthorizationError, ValidationError } from '../../../../../../lib/errors/index.js';
import { jourLocal } from '../../../../../../lib/dates.js';

const JOUR_VALIDE = /^\d{4}-\d{2}-\d{2}$/;
const HEURE_VALIDE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

function calculateHeures(heureArrivee, heureDepart) {
  if (!heureArrivee || !heureDepart) return null;
  const [hA, mA] = heureArrivee.split(':').map(Number);
  const [hD, mD] = heureDepart.split(':').map(Number);
  const totalMinutes = (hD * 60 + mD) - (hA * 60 + mA);
  if (totalMinutes <= 0) return null;
  return parseFloat((totalMinutes / 60).toFixed(2));
}

function todayDate() {
  return jourLocal();
}

async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.pointer);
  const chantierId = await parseChantierId(params);
  await verifyChantierEntreprise(chantierId, entrepriseId);

  const { searchParams } = new URL(request.url);
  const date = searchParams.get('date') || todayDate();

  const pointages = await pointageRepo.findByChantierAndDate(chantierId, date);
  return successResponse(pointages);
}

async function handlePOST(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.pointer);
  const chantierId = await parseChantierId(params);
  await verifyChantierEntreprise(chantierId, entrepriseId);

  const body = await request.json();
  const {
    id_ouvrier,
    date_pointage,
    heure_arrivee,
    heure_depart,
    statut,
    note,
  } = body;

  const idOuvrier = parseInt(id_ouvrier, 10);
  if (!idOuvrier || idOuvrier <= 0) {
    throw new ValidationError("L'ID ouvrier est requis");
  }

  // Le pointage est la présence d'un jour : pas de date à venir
  const jour = date_pointage || todayDate();
  // Rejette aussi un jour inexistant (« 2026-02-30 » deviendrait le 2 mars)
  if (!JOUR_VALIDE.test(jour) || jourLocal(new Date(`${jour}T12:00:00`)) !== jour) {
    throw new ValidationError('Date de pointage invalide');
  }
  if (jour > todayDate()) throw new ValidationError('Impossible de pointer une présence à venir');

  const etat = statut || 'present';
  valeurEnum('statut_pointage', etat, { champ: 'statut' });

  // Absent ou en congé : pas d'heures de présence
  const avecHeures = etat === 'present' || etat === 'retard';
  const arrivee = avecHeures ? heure_arrivee || null : null;
  const depart = avecHeures ? heure_depart || null : null;
  for (const h of [arrivee, depart]) {
    if (h && !HEURE_VALIDE.test(h)) throw new ValidationError('Heure invalide (format HH:MM)');
  }
  if (arrivee && depart && depart.slice(0, 5) <= arrivee.slice(0, 5)) {
    throw new ValidationError("L'heure de départ doit être après l'heure d'arrivée");
  }

  // Vérifier que l'ouvrier appartient à la même entreprise
  const ouvrier = await ouvrierRepo.findById(idOuvrier);
  if (parseInt(ouvrier.id_entreprise, 10) !== parseInt(entrepriseId, 10)) {
    throw new AuthorizationError("Cet ouvrier n'appartient pas à votre entreprise");
  }

  // Ses heures ne comptent que sur un chantier où il est affecté ce jour-là
  if (!(await pointageRepo.estAffecte(idOuvrier, chantierId, jour))) {
    throw new ValidationError("Cet ouvrier n'est pas affecté à ce chantier à cette date");
  }

  const idPointage = await pointageRepo.enregistrer({
    id_ouvrier: idOuvrier,
    id_chantier: chantierId,
    date_pointage: jour,
    heure_arrivee: arrivee,
    heure_depart: depart,
    heures_travaillees: calculateHeures(arrivee, depart),
    statut: etat,
    note: note || null,
    pointe_par: parseInt(session.user.id, 10),
  });

  return createdResponse({ message: 'Pointage enregistré avec succès', id_pointage: idPointage });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
