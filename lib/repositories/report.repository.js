import { BaseRepository } from './base.repository.js';

// Rapports d'inspection (table Rapport). La validation appartient à l'entreprise (chef affecté, admin),
// jamais à l'administration de la plateforme : voir lib/acces-rapport.js et /api/reports/[id]/decision.
export class ReportRepository extends BaseRepository {
  constructor() {
    super('Rapport', 'id_rapport');
  }

  // Pas de méthode avec tri libre : un `sort` venu de l'appelant finirait
  // tel quel dans le ORDER BY (injection SQL). Le tri est figé partout.

  /** Rapport avec son auteur, son chantier et son validateur ; null s'il n'existe pas. */
  async findDetail(id) {
    const rows = await this.raw(
      `SELECT r.*, u.prenom AS auteur_prenom, u.nom AS auteur_nom, u.email AS auteur_email,
         c.nom AS chantier_nom, c.numero AS chantier_numero, v.prenom AS validateur_prenom, v.nom AS validateur_nom
       FROM Rapport r
       JOIN Utilisateur u ON r.id_utilisateur = u.id_utilisateur
       LEFT JOIN Chantier c ON c.id_chantier = r.id_chantier
       LEFT JOIN Utilisateur v ON v.id_utilisateur = r.id_validateur
       WHERE r.id_rapport = ? LIMIT 1`,
      [id]
    );
    return rows[0] || null;
  }

  async countByUser(userId) {
    return this.count('id_utilisateur = ?', [userId]);
  }

  /** Décision sur un rapport en attente ; 0 ligne modifiée s'il a déjà été traité. */
  async decider(id, statut, validateurId, commentaire) {
    const resultat = await this.raw(
      `UPDATE Rapport SET statut = ?, commentaire_admin = ?, id_validateur = ?, date_validation = NOW(), date_modification = NOW()
       WHERE id_rapport = ? AND statut = 'en_attente'`,
      [statut, commentaire, validateurId, id]
    );
    return resultat.affectedRows;
  }
}

export const reportRepo = new ReportRepository();
