import { BaseRepository } from './base.repository.js';

export class PointageRepository extends BaseRepository {
  constructor() {
    super('Pointage', 'id_pointage');
  }

  async findByChantierAndDate(chantierId, date) {
    return this.raw(
      `SELECT p.*, o.nom, o.prenom, o.poste,
         (SELECT COUNT(*) FROM PointageHistorique h WHERE h.id_pointage = p.id_pointage) AS nb_modifications
       FROM Pointage p
       INNER JOIN Ouvrier o ON p.id_ouvrier = o.id_ouvrier
       WHERE p.id_chantier = ? AND p.date_pointage = ?
       ORDER BY o.nom ASC`,
      [chantierId, date]
    );
  }

  /**
   * Pointages du même jour sur les autres chantiers de l'entreprise, pour les ouvriers de l'équipe
   * de ce chantier : la page les affiche pour éviter un chevauchement d'heures.
   */
  async ailleursLeMemeJour(chantierId, date, entrepriseId) {
    return this.raw(
      `SELECT p.id_ouvrier, p.id_chantier, p.heure_arrivee, p.heure_depart, p.statut, c.nom AS chantier_nom
       FROM Pointage p
       INNER JOIN Chantier c ON c.id_chantier = p.id_chantier
       WHERE p.date_pointage = ? AND p.id_chantier != ? AND c.id_entreprise = ?
         AND p.id_ouvrier IN (SELECT id_ouvrier FROM AffectationChantier WHERE id_chantier = ?)
       ORDER BY p.heure_arrivee`,
      [date, chantierId, entrepriseId, chantierId]
    );
  }

  /** Tous les pointages d'un ouvrier ce jour-là, verrouillés jusqu'à la fin de la transaction. */
  async duJour(ouvrierId, date, conn) {
    return this.raw(
      `SELECT p.id_pointage, p.id_chantier, p.heure_arrivee, p.heure_depart, p.statut, p.note, p.pointe_par,
         c.nom AS chantier_nom
       FROM Pointage p
       INNER JOIN Chantier c ON c.id_chantier = p.id_chantier
       WHERE p.id_ouvrier = ? AND p.date_pointage = ?
       FOR UPDATE`,
      [ouvrierId, date],
      conn
    );
  }

  /** Copie la version remplacée d'un pointage dans PointageHistorique (migration 025). */
  async archiver(ancien, modifiePar, conn) {
    await this.raw(
      `INSERT INTO PointageHistorique (id_pointage, heure_arrivee, heure_depart, statut, note, pointe_par, modifie_par)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [ancien.id_pointage, ancien.heure_arrivee, ancien.heure_depart, ancien.statut, ancien.note, ancien.pointe_par, modifiePar],
      conn
    );
  }

  /** Versions remplacées d'un pointage, la plus récente d'abord, avec les noms des auteurs. */
  async historique(pointageId) {
    return this.raw(
      `SELECT h.id_historique, h.heure_arrivee, h.heure_depart, h.statut, h.note, h.modifie_le,
         CONCAT(a.prenom, ' ', a.nom) AS saisi_par, CONCAT(m.prenom, ' ', m.nom) AS modifie_par
       FROM PointageHistorique h
       LEFT JOIN Utilisateur a ON a.id_utilisateur = h.pointe_par
       LEFT JOIN Utilisateur m ON m.id_utilisateur = h.modifie_par
       WHERE h.id_pointage = ?
       ORDER BY h.modifie_le DESC, h.id_historique DESC`,
      [pointageId]
    );
  }

  /**
   * Enregistre la présence d'un ouvrier sur un chantier pour un jour : crée la ligne,
   * ou la corrige si ce jour est déjà pointé (clé unique ouvrier + chantier + date).
   * Renvoie l'id du pointage dans les deux cas.
   */
  async enregistrer(p, conn = null) {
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
       p.heures_travaillees, p.statut, p.note, p.pointe_par],
      conn
    );
    return result.insertId;
  }

  /** Périodes d'affectation de l'ouvrier à ce chantier (vide s'il n'en fait pas partie). */
  async affectations(ouvrierId, chantierId) {
    return this.raw(
      `SELECT id_affectation, date_debut, date_fin FROM AffectationChantier
       WHERE id_ouvrier = ? AND id_chantier = ?
       ORDER BY date_debut`,
      [ouvrierId, chantierId]
    );
  }

  /** Avance le début ou repousse la fin d'une affectation (extensionPourJour, lib/affectations.js). */
  async etendreAffectation({ id_affectation, date_debut, date_fin }, conn = null) {
    const [colonne, jour] = date_debut ? ['date_debut', date_debut] : ['date_fin', date_fin];
    await this.raw(
      `UPDATE AffectationChantier SET ${colonne} = ? WHERE id_affectation = ?`,
      [jour, id_affectation],
      conn
    );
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
