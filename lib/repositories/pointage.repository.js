import { BaseRepository } from './base.repository.js';

export class PointageRepository extends BaseRepository {
  constructor() {
    super('Pointage', 'id_pointage');
  }

  async findByChantierAndDate(chantierId, date) {
    return this.raw(
      `SELECT p.*, o.nom, o.prenom, o.poste
       FROM Pointage p
       INNER JOIN Ouvrier o ON p.id_ouvrier = o.id_ouvrier
       WHERE p.id_chantier = ? AND p.date_pointage = ?
       ORDER BY o.nom ASC`,
      [chantierId, date]
    );
  }

  /**
   * Enregistre la présence d'un ouvrier sur un chantier pour un jour : crée la ligne,
   * ou la corrige si ce jour est déjà pointé (clé unique ouvrier + chantier + date).
   * Renvoie l'id du pointage dans les deux cas.
   */
  async enregistrer(p) {
    const result = await this.raw(
      `INSERT INTO Pointage
         (id_ouvrier, id_chantier, date_pointage, heure_arrivee, heure_depart, heures_travaillees, statut, note, pointe_par)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         id_pointage = LAST_INSERT_ID(id_pointage),
         heure_arrivee = VALUES(heure_arrivee), heure_depart = VALUES(heure_depart),
         heures_travaillees = VALUES(heures_travaillees), statut = VALUES(statut),
         note = VALUES(note), pointe_par = VALUES(pointe_par)`,
      [p.id_ouvrier, p.id_chantier, p.date_pointage, p.heure_arrivee, p.heure_depart,
       p.heures_travaillees, p.statut, p.note, p.pointe_par]
    );
    return result.insertId;
  }

  /** Vrai si l'ouvrier est affecté au chantier à cette date (affectation en cours ce jour-là). */
  async estAffecte(ouvrierId, chantierId, date) {
    const rows = await this.raw(
      `SELECT 1 FROM AffectationChantier
       WHERE id_ouvrier = ? AND id_chantier = ?
         AND date_debut <= ? AND (date_fin IS NULL OR date_fin >= ?)
       LIMIT 1`,
      [ouvrierId, chantierId, date, date]
    );
    return rows.length > 0;
  }

  async findByOuvrier(ouvrierId, { mois, annee } = {}) {
    const whereClauses = ['id_ouvrier = ?'];
    const params = [ouvrierId];

    if (mois && annee) {
      whereClauses.push('MONTH(date_pointage) = ? AND YEAR(date_pointage) = ?');
      params.push(parseInt(mois, 10), parseInt(annee, 10));
    } else if (annee) {
      whereClauses.push('YEAR(date_pointage) = ?');
      params.push(parseInt(annee, 10));
    }

    return this.raw(
      `SELECT * FROM Pointage WHERE ${whereClauses.join(' AND ')} ORDER BY date_pointage DESC`,
      params
    );
  }

  async calculateHeures(ouvrierId, chantierId, mois, annee) {
    const rows = await this.raw(
      `SELECT COALESCE(SUM(heures_travaillees), 0) AS total_heures
       FROM Pointage
       WHERE id_ouvrier = ?
         AND id_chantier = ?
         AND MONTH(date_pointage) = ?
         AND YEAR(date_pointage) = ?`,
      [ouvrierId, chantierId, parseInt(mois, 10), parseInt(annee, 10)]
    );
    return parseFloat(rows[0]?.total_heures ?? 0);
  }
}

export const pointageRepo = new PointageRepository();
