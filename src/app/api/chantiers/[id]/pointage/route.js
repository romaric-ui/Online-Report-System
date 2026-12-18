import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { pointageRepo } from '../../../../../../lib/repositories/pointage.repository.js';
import { ouvrierRepo } from '../../../../../../lib/repositories/ouvrier.repository.js';
import { chantierSuiviRepo } from '../../../../../../lib/repositories/chantier-suivi.repository.js';
import { apiHandler, successResponse, createdResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId, estMembreChantier } from '../../../../../../lib/tenant.js';
import { valeurEnum, STATUTS_POINTAGE_AVEC_HEURES } from '../../../../../../lib/enums.js';
import { DROITS, limiteAuxChantiersAffectes } from '../../../../../../lib/droits.js';
import { AuthenticationError, AuthorizationError, ConflictError, ValidationError } from '../../../../../../lib/errors/index.js';
import { jourLocal, estJourValide } from '../../../../../../lib/dates.js';
import { couvre, extensionPourJour } from '../../../../../../lib/affectations.js';
import { chevauchent, libellePlage, champsModifies } from '../../../../../../lib/pointage.js';
import { exigerChantierOuvert } from '../../../../../../lib/chantier-statut.js';

const HEURE_VALIDE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
// Jour hors des périodes d'affectation : étendre l'affectation à ce jour, ou pointer ce jour seulement
const CHOIX_HORS_AFFECTATION = ['etendre', 'jour_seul'];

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

// Nom d'un autre chantier, montré seulement à qui le voit (un chef ne voit que ses chantiers)
async function nomDuChantier(chantierId, nom, session) {
  if (!limiteAuxChantiersAffectes(session.user.roleEntreprise)) return nom;
  return (await estMembreChantier(chantierId, session.user.id)) ? nom : 'un autre chantier';
}

async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  requireTenant(session);
  requireRole(session, DROITS.pointer);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const { searchParams } = new URL(request.url);
  const date = searchParams.get('date') || todayDate();

  const [pointages, autres] = await Promise.all([
    pointageRepo.findByChantierAndDate(chantierId, date),
    pointageRepo.ailleursLeMemeJour(chantierId, date, parseInt(requireTenant(session), 10)),
  ]);
  // Plages déjà pointées ailleurs ce jour-là, par ouvrier : la page les affiche sur la ligne
  const ailleurs = await Promise.all(autres.map(async (a) => ({
    ...a, chantier_nom: await nomDuChantier(a.id_chantier, a.chantier_nom, session),
  })));
  return successResponse({ pointages, ailleurs });
}

async function handlePOST(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.pointer);
  const chantierId = await parseChantierId(params, session);
  const chantier = await verifyChantierAcces(chantierId, session);
  exigerChantierOuvert(chantier, 'aucun pointage possible');

  const body = await request.json();
  const {
    id_ouvrier,
    date_pointage,
    heure_arrivee,
    heure_depart,
    statut,
    note,
    hors_affectation,
  } = body;

  const idOuvrier = parseInt(id_ouvrier, 10);
  if (!idOuvrier || idOuvrier <= 0) {
    throw new ValidationError("L'ID ouvrier est requis");
  }

  // Le pointage est la présence d'un jour : pas de date à venir
  const jour = date_pointage || todayDate();
  if (!estJourValide(jour)) {
    throw new ValidationError('Date de pointage invalide');
  }
  if (jour > todayDate()) throw new ValidationError('Impossible de pointer une présence à venir');
  // Chantier en pause ce jour-là (du début inclus à la reprise exclue) : personne n'y travaille
  if (await chantierSuiviRepo.jourEnPause(chantierId, jour)) {
    throw new ConflictError('Le chantier était en pause ce jour-là : aucun pointage possible', 'CHANTIER_EN_PAUSE');
  }

  const etat = statut || 'present';
  valeurEnum('statut_pointage', etat, { champ: 'statut' });

  // Absent ou en congé : pas d'heures de présence
  const avecHeures = STATUTS_POINTAGE_AVEC_HEURES.includes(etat);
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

  // L'ouvrier doit faire partie de l'équipe du chantier. Un jour hors de ses périodes d'affectation
  // se pointe quand même, sur choix explicite : étendre l'affectation à ce jour, ou ce jour seulement.
  const affectations = await pointageRepo.affectations(idOuvrier, chantierId);
  if (!affectations.length) {
    throw new ValidationError("Cet ouvrier ne fait pas partie de l'équipe de ce chantier : affectez-le d'abord");
  }
  let extension = null;
  if (!affectations.some((a) => couvre(a, jour))) {
    if (hors_affectation === undefined || hors_affectation === null) {
      throw new ConflictError("Cet ouvrier n'est pas affecté à ce chantier à cette date", 'HORS_AFFECTATION');
    }
    if (!CHOIX_HORS_AFFECTATION.includes(hors_affectation)) {
      throw new ValidationError('Choix invalide pour un jour hors affectation');
    }
    if (hors_affectation === 'etendre') extension = extensionPourJour(affectations, jour);
  }

  const auteur = parseInt(session.user.id, 10);
  const nouveau = { heure_arrivee: arrivee, heure_depart: depart, statut: etat, note: note || null };

  const idPointage = await pointageRepo.transaction(async (conn) => {
    // Un ouvrier n'est pas à deux endroits à la fois : ses plages sur les autres chantiers ce jour-là
    // ne doivent pas chevaucher celle-ci (lignes verrouillées le temps de la transaction)
    const duJour = await pointageRepo.duJour(idOuvrier, jour, conn);
    const conflit = duJour.find((p) => p.id_chantier !== chantierId && chevauchent(p, nouveau));
    if (conflit) {
      const ailleurs = await nomDuChantier(conflit.id_chantier, conflit.chantier_nom, session);
      throw new ConflictError(
        `Cet ouvrier est déjà pointé ${libellePlage(conflit)} sur ${ailleurs} ce jour-là : les heures ne peuvent pas se chevaucher`,
        'CHEVAUCHEMENT'
      );
    }

    // Correction d'un pointage existant : la version remplacée part dans l'historique
    const existant = duJour.find((p) => p.id_chantier === chantierId);
    if (existant && champsModifies(existant, nouveau).length) await pointageRepo.archiver(existant, auteur, conn);

    if (extension) await pointageRepo.etendreAffectation(extension, conn);
    return pointageRepo.enregistrer({
      id_ouvrier: idOuvrier,
      id_chantier: chantierId,
      date_pointage: jour,
      ...nouveau,
      heures_travaillees: calculateHeures(arrivee, depart),
      pointe_par: auteur,
    }, conn);
  });

  return createdResponse({
    message: 'Pointage enregistré avec succès',
    id_pointage: idPointage,
    affectation_etendue: Boolean(extension),
  });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
