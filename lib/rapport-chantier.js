// Rapport de chantier d'une période (onglet Rapports) : données de l'aperçu et contenu figé à la soumission.
// Lu par /api/chantiers/[id]/rapports (aperçu, soumission, lecture d'un rapport soumis).
import { chantierRepo } from './repositories/chantier.repository.js';
import { aLeDroit, DROITS, ROLES_LIMITES_AUX_CHANTIERS } from './droits.js';
import { estJourValide, jourLocal, jourDecale } from './dates.js';
import { MOTIFS_PAUSE, dureePause } from './chantier-statut.js';
import { ValidationError } from './errors/index.js';

export const SECTIONS_RAPPORT = ['journal', 'taches', 'equipe', 'budget', 'securite', 'photos'];

// Au-delà, le rapport (journal, photos) deviendrait trop lourd à figer et à lire
export const DUREE_MAX_JOURS = 366;

export const LONGUEUR_COMMENTAIRE = 2000;

/** Période AAAA-MM-JJ reçue du client : jours valides, début avant fin, pas dans le futur, 366 jours au plus. */
export function lirePeriode(dateDebut, dateFin) {
  if (!estJourValide(dateDebut) || !estJourValide(dateFin)) {
    throw new ValidationError('Période invalide (dates au format AAAA-MM-JJ)');
  }
  if (dateDebut > dateFin) throw new ValidationError('La date de début doit précéder la date de fin');
  if (dateDebut > jourLocal()) throw new ValidationError('La période ne peut pas commencer après aujourd’hui');
  const jours = (new Date(`${dateFin}T12:00:00`) - new Date(`${dateDebut}T12:00:00`)) / 86400000 + 1;
  if (jours > DUREE_MAX_JOURS) throw new ValidationError(`Période limitée à ${DUREE_MAX_JOURS} jours`);
  return { dateDebut, dateFin };
}

/**
 * Sections retenues : { journal: true, … } reçu du client, réduit aux sections connues.
 * Absent : toutes. Le budget est retiré sans le droit suivreBudget.
 */
export function lireSections(valeur, roleEntreprise) {
  const choisies = valeur && typeof valeur === 'object' && !Array.isArray(valeur)
    ? SECTIONS_RAPPORT.filter((s) => valeur[s] === true)
    : [...SECTIONS_RAPPORT];
  const retenues = aLeDroit(roleEntreprise, 'suivreBudget') ? choisies : choisies.filter((s) => s !== 'budget');
  if (!retenues.length) throw new ValidationError('Choisissez au moins une section');
  return retenues;
}

const nombre = (v) => parseFloat(v) || 0;
const entier = (v) => parseInt(v, 10) || 0;

/**
 * Données du rapport pour le chantier (déjà contrôlé par verifyChantierAcces) et la période.
 * Seules les sections demandées sont lues ; le budget ne l'est jamais sans suivreBudget (lireSections).
 */
export async function donneesRapport(chantier, { dateDebut, dateFin }, sections) {
  const id = chantier.id_chantier;
  const avec = (s) => sections.includes(s);
  const rien = async () => null;

  const [entreprise, pauses, journal, taches, equipe, budget, securite, photos] = await Promise.all([
    chantierRepo.raw('SELECT nom FROM Entreprise WHERE id_entreprise = ? LIMIT 1', [chantier.id_entreprise]),

    // Pauses qui touchent la période (jours de pause : du début inclus à la reprise exclue)
    chantierRepo.raw(
      `SELECT debut, fin, motif, detail FROM ChantierPause
       WHERE id_chantier = ? AND debut <= ? AND (fin IS NULL OR fin > ?)
       ORDER BY debut ASC`,
      [id, dateFin, dateDebut]
    ),

    avec('journal') ? chantierRepo.raw(
      `SELECT date_journal, meteo, resume, travaux_realises, problemes, decisions, observations
       FROM JournalChantier
       WHERE id_chantier = ? AND date_journal BETWEEN ? AND ?
       ORDER BY date_journal ASC`,
      [id, dateDebut, dateFin]
    ) : rien(),

    avec('taches') ? Promise.all([
      chantierRepo.raw(
        `SELECT COUNT(*) AS total,
           SUM(statut = 'a_faire') AS a_faire,
           SUM(statut = 'en_cours') AS en_cours,
           SUM(statut = 'termine') AS terminees,
           SUM(date_fin_prevue < CURDATE() AND statut != 'termine') AS en_retard
         FROM Tache WHERE id_chantier = ?`,
        [id]
      ),
      chantierRepo.raw(
        `SELECT nom, statut, pourcentage, date_fin_prevue, priorite
         FROM Tache
         WHERE id_chantier = ?
           AND (statut = 'en_cours' OR (date_fin_prevue < CURDATE() AND statut != 'termine'))
         ORDER BY FIELD(statut, 'en_cours', 'a_faire', 'en_attente'), date_fin_prevue ASC
         LIMIT 30`,
        [id]
      ),
    ]) : rien(),

    // Ouvriers affectés pendant la période, ou pointés sur ce chantier pendant la période
    avec('equipe') ? chantierRepo.raw(
      `SELECT o.nom, o.prenom, COALESCE(p.jours, 0) AS jours_presents, COALESCE(p.heures, 0) AS heures_periode
       FROM Ouvrier o
       LEFT JOIN (
         SELECT id_ouvrier, SUM(statut IN ('present', 'retard')) AS jours, SUM(COALESCE(heures_travaillees, 0)) AS heures
         FROM Pointage
         WHERE id_chantier = ? AND date_pointage BETWEEN ? AND ?
         GROUP BY id_ouvrier
       ) p ON p.id_ouvrier = o.id_ouvrier
       WHERE o.id_entreprise = ?
         AND (p.id_ouvrier IS NOT NULL OR o.id_ouvrier IN (
           SELECT id_ouvrier FROM AffectationChantier
           WHERE id_chantier = ? AND date_debut <= ? AND (date_fin IS NULL OR date_fin >= ?)
         ))
       ORDER BY o.nom, o.prenom`,
      [id, dateDebut, dateFin, chantier.id_entreprise, id, dateFin, dateDebut]
    ) : rien(),

    avec('budget') ? Promise.all([
      chantierRepo.raw('SELECT budget_total, devise FROM BudgetChantier WHERE id_chantier = ? LIMIT 1', [id]),
      chantierRepo.raw(
        `SELECT COALESCE(SUM(montant), 0) AS total,
           COALESCE(SUM(CASE WHEN date_depense BETWEEN ? AND ? THEN montant END), 0) AS periode
         FROM Depense WHERE id_chantier = ? AND statut = 'validee'`,
        [dateDebut, dateFin, id]
      ),
      chantierRepo.raw(
        // La dépense n'a pas de colonne description : son libellé est repris sous ce nom dans le rapport
        `SELECT libelle AS description, montant, categorie, date_depense
         FROM Depense
         WHERE id_chantier = ? AND statut = 'validee' AND date_depense BETWEEN ? AND ?
         ORDER BY date_depense ASC
         LIMIT 100`,
        [id, dateDebut, dateFin]
      ),
    ]) : rien(),

    avec('securite') ? Promise.all([
      chantierRepo.raw(
        `SELECT AVG(score) AS score_moyen, COUNT(*) AS nb
         FROM ChecklistSecurite
         WHERE id_chantier = ? AND date_checklist BETWEEN ? AND ?`,
        [id, dateDebut, dateFin]
      ),
      chantierRepo.raw(
        `SELECT type_incident, gravite, date_incident, description, statut
         FROM IncidentSecurite
         WHERE id_chantier = ? AND DATE(date_incident) BETWEEN ? AND ?
         ORDER BY date_incident ASC`,
        [id, dateDebut, dateFin]
      ),
    ]) : rien(),

    avec('photos') ? chantierRepo.raw(
      `SELECT url, legende, type_photo, created_at
       FROM PhotoChantier
       WHERE id_chantier = ? AND DATE(created_at) BETWEEN ? AND ?
       ORDER BY created_at ASC
       LIMIT 24`,
      [id, dateDebut, dateFin]
    ) : rien(),
  ]);

  const donnees = {
    periode: { date_debut: dateDebut, date_fin: dateFin },
    sections,
    genere_le: new Date().toISOString(),
    chantier: {
      nom: chantier.nom,
      reference: chantier.reference || null,
      client_nom: chantier.client_nom || null,
      adresse: chantier.adresse || null,
      ville: chantier.ville || null,
      statut: chantier.statut,
      progression: nombre(chantier.progression),
      date_debut: chantier.date_debut ? jourLocal(chantier.date_debut) : null,
      date_fin_prevue: chantier.date_fin_prevue ? jourLocal(chantier.date_fin_prevue) : null,
      entreprise_nom: entreprise[0]?.nom || null,
    },
  };

  // Arrêts de la période, toujours présents : ils expliquent un journal vide ou des jours sans pointage
  const lendemainFin = jourDecale(1, dateFin);
  const listePauses = (pauses || []).map((p) => {
    const debut = jourLocal(p.debut);
    const fin = p.fin ? jourLocal(p.fin) : null;
    const de = debut > dateDebut ? debut : dateDebut;
    const finPause = fin || jourDecale(1); // pause en cours : aujourd'hui compris
    const a = finPause < lendemainFin ? finPause : lendemainFin;
    return {
      debut, fin, motif: p.motif, libelle: MOTIFS_PAUSE[p.motif] || p.motif, detail: p.detail || null,
      jours_periode: dureePause({ debut: de, fin: a }),
    };
  });
  donnees.pauses = { liste: listePauses, jours_arret: listePauses.reduce((n, p) => n + p.jours_periode, 0) };

  if (journal) {
    donnees.journal = journal.map((j) => ({ ...j, date_journal: jourLocal(j.date_journal) }));
  }
  if (taches) {
    const [[stats = {}], liste] = taches;
    donnees.taches = {
      stats: {
        total: entier(stats.total), a_faire: entier(stats.a_faire), en_cours: entier(stats.en_cours),
        terminees: entier(stats.terminees), en_retard: entier(stats.en_retard),
      },
      liste: liste.map((t) => ({
        ...t, pourcentage: nombre(t.pourcentage), date_fin_prevue: t.date_fin_prevue ? jourLocal(t.date_fin_prevue) : null,
      })),
    };
  }
  if (equipe) {
    donnees.equipe = equipe.map((o) => ({
      nom: o.nom, prenom: o.prenom, jours_presents: entier(o.jours_presents), heures_periode: nombre(o.heures_periode),
    }));
  }
  if (budget) {
    // Budget de l'onglet Budget (BudgetChantier) ; à défaut, celui saisi à la création du chantier
    const [[prevision], [totaux = {}], depenses] = budget;
    const prevu = nombre(prevision ? prevision.budget_total : chantier.budget_prevu);
    const total = nombre(totaux.total);
    donnees.budget = {
      devise: prevision?.devise || 'XOF',
      budget_prevu: prevu,
      depense_periode: nombre(totaux.periode),
      depense_totale: total,
      reste: prevu - total,
      pourcentage: prevu > 0 ? Math.round((total / prevu) * 1000) / 10 : 0,
      depenses: depenses.map((d) => ({ ...d, montant: nombre(d.montant), date_depense: jourLocal(d.date_depense) })),
    };
  }
  if (securite) {
    const [[checklists = {}], incidents] = securite;
    donnees.securite = {
      score_hse_moyen: checklists.score_moyen === null || checklists.score_moyen === undefined
        ? null : Math.round(nombre(checklists.score_moyen) * 10) / 10,
      nb_checklists: entier(checklists.nb),
      incidents,
    };
  }
  if (photos) donnees.photos = photos;
  return donnees;
}

const jourFr = (jour) => new Date(`${jourLocal(jour)}T12:00:00`).toLocaleDateString('fr-FR');

/** « du 01/12/2026 au 07/12/2026 » (emails). */
export function libellePeriodeRapport(dateDebut, dateFin) {
  return `du ${jourFr(dateDebut)} au ${jourFr(dateFin)}`;
}

/** Nom affiché d'un compte (session ou ligne Utilisateur). */
export function nomComplet(compte) {
  return [compte?.prenom, compte?.nom].filter(Boolean).join(' ') || compte?.email || 'Un membre';
}

/**
 * Comptes qui peuvent valider un rapport du chantier : admins de l'entreprise et chefs affectés au chantier,
 * actifs, sauf l'auteur. Partagé par les rapports de chantier et les rapports d'inspection.
 */
export function valideursDuChantier(chantierId, entrepriseId, auteurId) {
  return chantierRepo.raw(
    `SELECT u.email, u.prenom, u.nom
     FROM Utilisateur u
     WHERE u.id_entreprise = ? AND u.statut != 'bloque' AND u.id_utilisateur != ?
       AND u.id_role_entreprise IN (?)
       AND (u.id_role_entreprise NOT IN (?)
         OR u.id_utilisateur IN (SELECT id_utilisateur FROM ChantierMembre WHERE id_chantier = ?))`,
    [entrepriseId, auteurId, DROITS.validerRapport, ROLES_LIMITES_AUX_CHANTIERS, chantierId]
  );
}

/** Colonne JSON : objet avec MySQL, texte avec MariaDB. */
export function lireJson(valeur) {
  if (typeof valeur !== 'string') return valeur;
  try { return JSON.parse(valeur); } catch { return null; }
}

/** Contenu figé d'un rapport, sans le budget pour un rôle qui n'a pas suivreBudget. */
export function contenuPourRole(contenu, roleEntreprise) {
  const donnees = lireJson(contenu);
  if (!donnees || aLeDroit(roleEntreprise, 'suivreBudget')) return donnees;
  const reste = { ...donnees, sections: (donnees.sections || []).filter((s) => s !== 'budget') };
  delete reste.budget;
  return reste;
}
