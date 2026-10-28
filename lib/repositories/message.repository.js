import { BaseRepository } from './base.repository.js';

export class MessageRepository extends BaseRepository {
  constructor() {
    super('Message', 'id_message');
  }

  async findAll({ page = 1, limit = 20, statut = null } = {}) {
    const filters = ['1'];
    const params = [];

    if (statut) {
      filters.push('statut = ?');
      params.push(statut);
    }

    return super.findAll({
      page,
      limit,
      orderBy: 'date_creation DESC',
      where: filters.join(' AND '),
      params,
    });
  }

  /** Messages avec le nom de leur auteur (l'email du compte prime sur celui saisi). */
  async findAllAvecAuteur({ statut = null, limit = 500 } = {}) {
    const params = [];
    let sql = `SELECT m.id_message, m.id_utilisateur, m.sujet, m.contenu, m.statut, m.reponse, m.date_creation,
        u.nom, u.prenom, COALESCE(u.email, m.email) AS email
      FROM Message m
      LEFT JOIN Utilisateur u ON u.id_utilisateur = m.id_utilisateur`;
    if (statut) {
      sql += ' WHERE m.statut = ?';
      params.push(statut);
    }
    sql += ' ORDER BY m.date_creation DESC LIMIT ?';
    params.push(limit);
    return this.raw(sql, params);
  }

  /** Colonnes présentes dans toutes les versions de la table Message (statut, reponse). */
  async reply(id, reponse) {
    return this.raw('UPDATE Message SET statut = ?, reponse = ? WHERE id_message = ?', ['repondu', reponse, id]);
  }

  async markAsRead(id) {
    return this.raw('UPDATE Message SET statut = ? WHERE id_message = ?', ['lu', id]);
  }
}

export const messageRepo = new MessageRepository();
