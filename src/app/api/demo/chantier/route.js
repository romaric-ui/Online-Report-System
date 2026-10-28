import { successResponse, errorResponse } from '../../../../../lib/api-response.js';
import { connectDB } from '../../../../../lib/database.js';
import { NotFoundError } from '../../../../../lib/errors/index.js';


const apiHandler = (handler) => async (request, context) => {
  try { return await handler(request, context); }
  catch (error) { return errorResponse(error, request); }
};

// Route publique : elle ne sert que le chantier de démonstration déclaré dans DEMO_CHANTIER_ID
// (et, si DEMO_ENTREPRISE_ID est renseigné, seulement s'il appartient à cette entreprise).
// Sans configuration, rien n'est servi : jamais le chantier d'un vrai client par défaut.
async function handleGET() {
  const chantierId = parseInt(process.env.DEMO_CHANTIER_ID, 10);
  if (!chantierId) throw new NotFoundError('Démonstration indisponible');
  const entrepriseDemo = parseInt(process.env.DEMO_ENTREPRISE_ID, 10) || null;
  const db = await connectDB();

  const [[chantier], [taches], [equipe], [depenses], [incidents]] = await Promise.all([
    db.query(
      `SELECT nom, ville, pays, statut, progression, date_debut, date_fin_prevue, budget_prevu, description
       FROM Chantier WHERE id_chantier = ? ${entrepriseDemo ? 'AND id_entreprise = ?' : ''} LIMIT 1`,
      entrepriseDemo ? [chantierId, entrepriseDemo] : [chantierId]
    ),
    db.query(`SELECT nom, statut, pourcentage, priorite, date_fin_prevue FROM Tache WHERE id_chantier = ? ORDER BY date_debut ASC`, [chantierId]),
    db.query(`SELECT o.nom, o.prenom, o.poste FROM Ouvrier o INNER JOIN AffectationChantier a ON o.id_ouvrier = a.id_ouvrier WHERE a.id_chantier = ?`, [chantierId]),
    db.query(`SELECT libelle, montant, categorie, date_depense, statut FROM Depense WHERE id_chantier = ? ORDER BY date_depense DESC LIMIT 5`, [chantierId]),
    db.query(`SELECT type_incident, gravite, statut, date_incident FROM IncidentSecurite WHERE id_chantier = ? ORDER BY date_incident DESC LIMIT 5`, [chantierId]),
  ]);
  if (!chantier[0]) throw new NotFoundError('Démonstration indisponible');

  return successResponse({
    chantier: chantier[0],
    taches,
    equipe,
    depenses,
    incidents,
  });
}

export const GET = apiHandler(handleGET);