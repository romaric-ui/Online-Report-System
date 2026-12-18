import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/options';
import { ouvrierRepo } from '../../../../../../lib/repositories/ouvrier.repository.js';
import { apiHandler, successResponse, createdResponse } from '../../../../../../lib/api-response.js';
import { requireTenant, requireRole, verifyChantierAcces, parseChantierId } from '../../../../../../lib/tenant.js';
import { DROITS, masquerTauxHoraire } from '../../../../../../lib/droits.js';
import { validateId } from '../../../../../../lib/security.js';
import { estJourValide, jourLocal } from '../../../../../../lib/dates.js';
import { chevauche } from '../../../../../../lib/affectations.js';
import { AuthenticationError, AuthorizationError, ConflictError, ValidationError } from '../../../../../../lib/errors/index.js';
import { checkFeature } from '../../../../../../lib/plan-guard.js';
import { connectDB } from '../../../../../../lib/database.js';

// Affectations des ouvriers au chantier (AffectationChantier) : une période, du début à la fin
// facultative. Le pointage d'un jour hors période reste possible (voir la route pointage).

function identifiant(valeur, champ) {
  const id = validateId(valeur, champ);
  if (!id.isValid) throw new ValidationError(id.error);
  return id.value;
}

// Début obligatoire, fin facultative et pas avant le début
function periode(body) {
  const debut = body.date_debut;
  const fin = body.date_fin || null;
  if (!estJourValide(debut)) throw new ValidationError('Date de début invalide');
  if (fin !== null && !estJourValide(fin)) throw new ValidationError('Date de fin invalide');
  if (fin && fin < debut) throw new ValidationError('La date de fin doit être après la date de début');
  return { debut, fin };
}

// Un ouvrier n'a qu'une affectation à la fois sur un chantier : les périodes ne se chevauchent pas
async function verifierChevauchement(db, { chantierId, ouvrierId, debut, fin, saufAffectation = 0 }) {
  const [autres] = await db.query(
    `SELECT id_affectation, date_debut, date_fin FROM AffectationChantier
     WHERE id_chantier = ? AND id_ouvrier = ? AND id_affectation != ?`,
    [chantierId, ouvrierId, saufAffectation]
  );
  const conflit = autres.find((a) => chevauche(
    debut, fin, jourLocal(a.date_debut), a.date_fin ? jourLocal(a.date_fin) : null
  ));
  if (conflit) throw new ConflictError('Cet ouvrier est déjà affecté à ce chantier sur une partie de cette période');
}

async function affectationDuChantier(db, idAffectation, chantierId) {
  const [rows] = await db.query(
    'SELECT * FROM AffectationChantier WHERE id_affectation = ? AND id_chantier = ? LIMIT 1',
    [idAffectation, chantierId]
  );
  if (!rows.length) throw new ValidationError('Affectation introuvable');
  return rows[0];
}

async function handleGET(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  await checkFeature(entrepriseId, 'equipes');
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const ouvriers = await ouvrierRepo.findByChantier(chantierId);
  return successResponse(masquerTauxHoraire(session.user.roleEntreprise, ouvriers));
}

async function handlePOST(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  const entrepriseId = requireTenant(session);
  requireRole(session, DROITS.gererChantier);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const body = await request.json();
  const ouvrierId = identifiant(body.id_ouvrier, 'ID ouvrier');
  const { debut, fin } = periode(body);

  // Vérifier que l'ouvrier appartient à la même entreprise
  const ouvrier = await ouvrierRepo.findById(ouvrierId);
  if (parseInt(ouvrier.id_entreprise, 10) !== parseInt(entrepriseId, 10)) {
    throw new AuthorizationError("Cet ouvrier n'appartient pas à votre entreprise");
  }

  const db = await connectDB();
  await verifierChevauchement(db, { chantierId, ouvrierId, debut, fin });
  const [result] = await db.query(
    `INSERT INTO AffectationChantier (id_chantier, id_ouvrier, date_debut, date_fin, role_chantier)
     VALUES (?, ?, ?, ?, ?)`,
    [chantierId, ouvrierId, debut, fin, body.role_chantier?.trim() || null]
  );

  return createdResponse({ message: 'Ouvrier affecté avec succès', id_affectation: result.insertId });
}

// PUT — dates et rôle d'une affectation du chantier
async function handlePUT(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  requireTenant(session);
  requireRole(session, DROITS.gererChantier);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const body = await request.json();
  const idAffectation = identifiant(body.id_affectation, 'ID affectation');
  const { debut, fin } = periode(body);

  const db = await connectDB();
  const affectation = await affectationDuChantier(db, idAffectation, chantierId);
  await verifierChevauchement(db, {
    chantierId, ouvrierId: affectation.id_ouvrier, debut, fin, saufAffectation: idAffectation,
  });
  await db.query(
    `UPDATE AffectationChantier SET date_debut = ?, date_fin = ?, role_chantier = ?
     WHERE id_affectation = ? AND id_chantier = ?`,
    [debut, fin, body.role_chantier?.trim() || null, idAffectation, chantierId]
  );

  return successResponse({ message: 'Affectation modifiée' });
}

// DELETE — retirer l'ouvrier du chantier. S'il y a déjà travaillé (pointages pendant l'affectation),
// l'affectation se termine aujourd'hui : l'historique reste, ses anciens pointages restent corrigeables.
// Sinon (erreur de saisie, affectation à venir), elle est supprimée.
async function handleDELETE(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError('Non authentifié');

  requireTenant(session);
  requireRole(session, DROITS.gererChantier);
  const chantierId = await parseChantierId(params, session);
  await verifyChantierAcces(chantierId, session);

  const { searchParams } = new URL(request.url);
  const idAffectation = identifiant(searchParams.get('id_affectation'), 'id_affectation');

  const db = await connectDB();
  const affectation = await affectationDuChantier(db, idAffectation, chantierId);
  const aujourdhui = jourLocal();
  const debut = jourLocal(affectation.date_debut);

  const [pointes] = debut <= aujourdhui
    ? await db.query(
      `SELECT 1 FROM Pointage
       WHERE id_ouvrier = ? AND id_chantier = ? AND date_pointage BETWEEN ? AND ?
       LIMIT 1`,
      [affectation.id_ouvrier, chantierId, debut, aujourdhui]
    )
    : [[]];

  if (pointes.length) {
    const fin = affectation.date_fin ? jourLocal(affectation.date_fin) : null;
    if (!fin || fin > aujourdhui) {
      await db.query(
        'UPDATE AffectationChantier SET date_fin = ? WHERE id_affectation = ? AND id_chantier = ?',
        [aujourdhui, idAffectation, chantierId]
      );
    }
    return successResponse({ message: 'Affectation terminée aujourd’hui, pointages conservés', terminee: true });
  }

  await db.query(
    'DELETE FROM AffectationChantier WHERE id_affectation = ? AND id_chantier = ?',
    [idAffectation, chantierId]
  );
  return successResponse({ message: 'Ouvrier retiré du chantier avec succès', terminee: false });
}

export const GET = apiHandler(handleGET);
export const POST = apiHandler(handlePOST);
export const PUT = apiHandler(handlePUT);
export const DELETE = apiHandler(handleDELETE);
