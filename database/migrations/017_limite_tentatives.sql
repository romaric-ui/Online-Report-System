-- Compteurs des limites de tentatives (connexion, envoi et saisie de codes, inscription),
-- partagés par toutes les instances du serveur et conservés après un redémarrage
-- (voir rateLimitCheck dans lib/security.js).
-- La clé (« login:email », « code-send-ip:1.2.3.4 »…) n'est stockée que sous forme
-- d'empreinte HMAC-SHA256 : la table ne contient ni email ni adresse IP lisible.
-- À exécuter une fois, AVANT de déployer le code qui l'utilise.

CREATE TABLE IF NOT EXISTS LimiteTentative (
  cle_hash     CHAR(64)      NOT NULL PRIMARY KEY,
  compteur     INT UNSIGNED  NOT NULL DEFAULT 0,
  fin_fenetre  DATETIME(3)   NOT NULL,                  -- le compteur repart à zéro après cette date
  INDEX idx_fin_fenetre (fin_fenetre)
) ENGINE=InnoDB;
