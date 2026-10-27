-- Jeton de connexion à usage unique, remis après la vérification de l'email
-- (voir lib/jeton-connexion.js). Remplace le mot de passe gardé dans sessionStorage.
-- À exécuter une fois, AVANT de déployer le code qui l'utilise.

CREATE TABLE IF NOT EXISTS JetonConnexion (
  id              INT PRIMARY KEY AUTO_INCREMENT,
  id_utilisateur  INT           NOT NULL,
  jeton_hash      CHAR(64)      NOT NULL,                -- sha256 du jeton, jamais le jeton lui-même
  expires_at      DATETIME      NOT NULL,
  created_at      TIMESTAMP     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (id_utilisateur) REFERENCES Utilisateur(id_utilisateur) ON DELETE CASCADE,
  UNIQUE KEY uk_jeton_hash (jeton_hash),
  INDEX idx_expires (expires_at)
) ENGINE=InnoDB;
