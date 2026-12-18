// Historique et pauses d'un chantier (migration 027). Les règles vivent dans lib/chantier-statut.js.
import { BaseRepository } from './base.repository.js';
import { appliquerAction } from '../chantier-statut.js';
import { jourLocal } from '../dates.js';
import { DROITS } from '../droits.js';

// Colonne JSON : objet avec MySQL, texte avec MariaDB
const lireJson = (v) => {
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return []; }
};

class ChantierSuiviRepository extends BaseRepository {
  constructor() {
    super('ChantierHistorique', 'id_historique');
  }

  /** Premier jour d'activité enregistrée (pointage, journal, dépense), ou null. */
  async premiereActivite(chantierId) {
    const [r] = await this.raw(
      `SELECT (SELECT MIN(date_pointage) FROM Pointage WHERE id_chantier = ?) AS pointage,
              (SELECT MIN(date_journal) FROM JournalChantier WHERE id_chantier = ?) AS journal,
              (SELECT MIN(date_depense) FROM Depense WHERE id_chantier = ?) AS depense`,
      [chantierId, chantierId, chantierId]
    );
    const jours = [r?.pointage, r?.journal, r?.depense].filter(Boolean).map((d) => jourLocal(d)).sort();
    return jours[0] || null;
  }

  /** Modification du chantier et sa ligne d'historique, ensemble. */
  async enregistrerModification(chantierId, maj, changements, auteur) {
    return this.transaction(async (conn) => {
      const champs = Object.keys(maj);
      await conn.query(
        `UPDATE Chantier SET ${champs.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id_chantier = ?`,
        [...champs.map((c) => maj[c]), chantierId]
      );
      await this.ajouterHistorique(chantierId, 'modification', changements, auteur, conn);
    });
  }

  async ajouterHistorique(chantierId, action, changements, auteur, conn) {
    await conn.query(
      'INSERT INTO ChantierHistorique (id_chantier, action, changements, modifie_par) VALUES (?, ?, ?, ?)',
      [chantierId, action, JSON.stringify(changements), auteur]
    );
  }

  /**
   * Action sur le statut, dans une transaction : chantier et pause en cours verrouillés, transition
   * vérifiée sur l'état relu (409 si un autre utilisateur l'a changé entre-temps), pause ouverte ou
   * fermée, ligne d'historique. `pause` : motif, détail, reprise prévue (lirePause).
   */
  async changerStatut(chantierId, action, { pause = null, decalerFin = false } = {}, auteur) {
    const aujourdhui = jourLocal();
    return this.transaction(async (conn) => {
      const [[chantier]] = await conn.query(
        'SELECT statut, date_debut, date_fin_prevue, date_fin_reelle FROM Chantier WHERE id_chantier = ? FOR UPDATE',
        [chantierId]
      );
      const [[pauseOuverte]] = await conn.query(
        'SELECT id_pause, debut FROM ChantierPause WHERE id_chantier = ? AND fin IS NULL ORDER BY debut DESC LIMIT 1 FOR UPDATE',
        [chantierId]
      );
      const { maj, changements } = appliquerAction(chantier, action, { aujourdhui, pauseOuverte, decalerFin });

      const champs = Object.keys(maj);
      await conn.query(
        `UPDATE Chantier SET ${champs.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id_chantier = ?`,
        [...champs.map((c) => maj[c]), chantierId]
      );
      if (action === 'pause') {
        await conn.query(
          `INSERT INTO ChantierPause (id_chantier, debut, motif, detail, reprise_prevue, mise_par)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [chantierId, aujourdhui, pause.motif, pause.detail, pause.reprise_prevue, auteur]
        );
        changements.push({ champ: 'motif_pause', avant: null, apres: pause.motif });
        if (pause.reprise_prevue) changements.push({ champ: 'reprise_prevue', avant: null, apres: pause.reprise_prevue });
      }
      // Reprise ou annulation pendant une pause : la pause se termine aujourd'hui
      if (pauseOuverte && (action === 'reprendre' || action === 'annuler')) {
        await conn.query('UPDATE ChantierPause SET fin = ?, reprise_par = ? WHERE id_pause = ?', [aujourdhui, auteur, pauseOuverte.id_pause]);
      }
      await this.ajouterHistorique(chantierId, action, changements, auteur, conn);
      return { statut: maj.statut, changements };
    });
  }

  /** Pause en cours (motif, début, reprise prévue, auteur), ou null. */
  async pauseEnCours(chantierId) {
    const [p] = await this.raw(
      `SELECT p.id_pause, p.debut, p.motif, p.detail, p.reprise_prevue, u.prenom, u.nom
       FROM ChantierPause p LEFT JOIN Utilisateur u ON u.id_utilisateur = p.mise_par
       WHERE p.id_chantier = ? AND p.fin IS NULL ORDER BY p.debut DESC LIMIT 1`,
      [chantierId]
    );
    return p || null;
  }

  /** Le jour tombe-t-il dans une pause (du début inclus à la reprise exclue) ? */
  async jourEnPause(chantierId, jour) {
    const lignes = await this.raw(
      'SELECT 1 FROM ChantierPause WHERE id_chantier = ? AND debut <= ? AND (fin IS NULL OR fin > ?) LIMIT 1',
      [chantierId, jour, jour]
    );
    return lignes.length > 0;
  }

  /** Pauses d'un chantier, la plus récente d'abord. */
  async pauses(chantierId) {
    return this.raw(
      `SELECT p.id_pause, p.debut, p.fin, p.motif, p.detail, p.reprise_prevue,
              m.prenom AS mise_par_prenom, m.nom AS mise_par_nom, r.prenom AS reprise_par_prenom, r.nom AS reprise_par_nom
       FROM ChantierPause p
       LEFT JOIN Utilisateur m ON m.id_utilisateur = p.mise_par
       LEFT JOIN Utilisateur r ON r.id_utilisateur = p.reprise_par
       WHERE p.id_chantier = ? ORDER BY p.debut DESC, p.id_pause DESC`,
      [chantierId]
    );
  }

  /** Historique du chantier, le plus récent d'abord, avec l'auteur. */
  async historique(chantierId) {
    const lignes = await this.raw(
      `SELECT h.id_historique, h.action, h.changements, h.modifie_le, u.prenom, u.nom
       FROM ChantierHistorique h LEFT JOIN Utilisateur u ON u.id_utilisateur = h.modifie_par
       WHERE h.id_chantier = ? ORDER BY h.modifie_le DESC, h.id_historique DESC`,
      [chantierId]
    );
    return lignes.map((l) => ({ ...l, changements: lireJson(l.changements) || [] }));
  }

  /** Nombre de modifications du formulaire (les changements de statut ne comptent pas). */
  async nbModifications(chantierId) {
    const [r] = await this.raw(
      "SELECT COUNT(*) AS n FROM ChantierHistorique WHERE id_chantier = ? AND action = 'modification'",
      [chantierId]
    );
    return Number(r?.n) || 0;
  }

  /** À prévenir d'une pause ou d'une reprise : membres affectés et admins de l'entreprise, actifs, sauf l'auteur. */
  async aPrevenir(chantierId, entrepriseId, auteur) {
    const lignes = await this.raw(
      `SELECT u.id_utilisateur FROM Utilisateur u
       WHERE u.id_entreprise = ? AND u.statut != 'bloque' AND u.id_utilisateur != ?
         AND (u.id_role_entreprise IN (?)
           OR u.id_utilisateur IN (SELECT id_utilisateur FROM ChantierMembre WHERE id_chantier = ?))`,
      [entrepriseId, auteur, DROITS.gererEntreprise, chantierId]
    );
    return lignes.map((l) => l.id_utilisateur);
  }
}

export const chantierSuiviRepo = new ChantierSuiviRepository();
