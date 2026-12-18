-- Modification et pause d'un chantier (constats 5.1 et 5.4 du guide de test).
-- ChantierHistorique : chaque modification du chantier (fenêtre « Modifier le chantier ») et chaque
-- changement de statut (démarrer, pause, reprise, terminer, annuler, rouvrir), avec son auteur : les
-- anciennes valeurs restent consultables. `changements` : liste JSON [{ champ, avant, apres }].
-- ChantierPause : périodes de pause, motif obligatoire. Jours de pause : du début inclus à la reprise
-- exclue ; le pointage y est refusé.
-- Règles de suppression (comme 026) : un chantier vide s'efface avec son historique et ses pauses
-- (CASCADE) ; les auteurs sont des comptes, jamais supprimés (RESTRICT).
-- À exécuter AVANT de déployer le code qui l'utilise. Reportée dans database/schema.sql.

CREATE TABLE ChantierHistorique (
  id_historique  INT NOT NULL AUTO_INCREMENT,
  id_chantier    INT NOT NULL,
  action         ENUM('modification','demarrer','pause','reprendre','terminer','annuler','rouvrir') NOT NULL,
  changements    JSON NOT NULL,
  modifie_par    INT NOT NULL,
  modifie_le     TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_historique),
  KEY idx_chantierhistorique_chantier (id_chantier, modifie_le),
  KEY modifie_par (modifie_par),
  CONSTRAINT fk_chantierhistorique_id_chantier FOREIGN KEY (id_chantier) REFERENCES Chantier (id_chantier) ON DELETE CASCADE,
  CONSTRAINT fk_chantierhistorique_modifie_par FOREIGN KEY (modifie_par) REFERENCES Utilisateur (id_utilisateur) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ChantierPause (
  id_pause        INT NOT NULL AUTO_INCREMENT,
  id_chantier     INT NOT NULL,
  debut           DATE NOT NULL,
  fin             DATE DEFAULT NULL,
  motif           ENUM('intemperies','paiement_client','materiaux','autorisation','decision_client','autre') NOT NULL,
  detail          VARCHAR(255) DEFAULT NULL,
  reprise_prevue  DATE DEFAULT NULL,
  mise_par        INT NOT NULL,
  reprise_par     INT DEFAULT NULL,
  created_at      TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_pause),
  KEY idx_chantierpause_chantier (id_chantier, debut),
  KEY mise_par (mise_par),
  KEY reprise_par (reprise_par),
  CONSTRAINT fk_chantierpause_id_chantier FOREIGN KEY (id_chantier) REFERENCES Chantier (id_chantier) ON DELETE CASCADE,
  CONSTRAINT fk_chantierpause_mise_par FOREIGN KEY (mise_par) REFERENCES Utilisateur (id_utilisateur) ON DELETE RESTRICT,
  CONSTRAINT fk_chantierpause_reprise_par FOREIGN KEY (reprise_par) REFERENCES Utilisateur (id_utilisateur) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
