-- Rapports de chantier soumis à validation (onglet Rapports d'un chantier).
-- Un conducteur, un chef ou l'admin de l'entreprise génère le rapport d'une période et le soumet :
-- son contenu (journal, tâches, équipe, budget, sécurité, photos) est figé dans `contenu` au moment
-- de la soumission, pour qu'un rapport validé ne change plus si le journal est modifié ensuite.
-- Les chefs affectés au chantier et l'admin de l'entreprise le valident ou le rejettent ; jamais son auteur.
-- Un chantier supprimé efface ses rapports ; un compte supprimé laisse le rapport sans auteur ni validateur.
-- À exécuter AVANT de déployer le code qui l'utilise : l'onglet Rapports lit cette table.

CREATE TABLE IF NOT EXISTS RapportChantier (
  id_rapport_chantier INT PRIMARY KEY AUTO_INCREMENT,
  id_chantier     INT NOT NULL,
  id_auteur       INT,
  date_debut      DATE NOT NULL,
  date_fin        DATE NOT NULL,
  sections        JSON NOT NULL,
  contenu         JSON NOT NULL,
  statut          ENUM('en_attente','valide','rejete') NOT NULL DEFAULT 'en_attente',
  commentaire     TEXT,
  id_validateur   INT,
  date_decision   DATETIME,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_rapportchantier_chantier (id_chantier, created_at),
  FOREIGN KEY (id_chantier)   REFERENCES Chantier(id_chantier)       ON DELETE CASCADE,
  FOREIGN KEY (id_auteur)     REFERENCES Utilisateur(id_utilisateur) ON DELETE SET NULL,
  FOREIGN KEY (id_validateur) REFERENCES Utilisateur(id_utilisateur) ON DELETE SET NULL
) ENGINE=InnoDB;
