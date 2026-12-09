-- Historique des pointages : quand un pointage déjà enregistré est corrigé (même ouvrier, même chantier,
-- même jour), la version remplacée est copiée ici avec l'auteur de la correction.
-- statut en VARCHAR : copie d'une valeur déjà vérifiée par l'ENUM de Pointage.
-- À exécuter AVANT de déployer le code qui l'utilise : sans cette table, aucun pointage ne s'enregistre.

CREATE TABLE IF NOT EXISTS PointageHistorique (
  id_historique  INT PRIMARY KEY AUTO_INCREMENT,
  id_pointage    INT NOT NULL,
  heure_arrivee  TIME NULL,
  heure_depart   TIME NULL,
  statut         VARCHAR(20) NULL,
  note           TEXT NULL,
  pointe_par     INT NULL,
  modifie_par    INT NULL,
  modifie_le     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_historique_pointage (id_pointage),
  FOREIGN KEY (id_pointage) REFERENCES Pointage(id_pointage) ON DELETE CASCADE,
  FOREIGN KEY (pointe_par)  REFERENCES Utilisateur(id_utilisateur) ON DELETE SET NULL,
  FOREIGN KEY (modifie_par) REFERENCES Utilisateur(id_utilisateur) ON DELETE SET NULL
) ENGINE=InnoDB;
