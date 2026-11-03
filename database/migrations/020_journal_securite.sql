-- Journal des événements de sécurité (OWASP A09) : connexions, accès refusés, limites de
-- tentatives atteintes, changements de mot de passe, actions du back-office, invitations,
-- membres et chefs de chantier. Écrit par lib/journal-securite.js (liste des types : EVENEMENTS).
-- Jamais de mot de passe, de code ni de jeton ; pas d'email dans `detail`.
-- Pas de clé étrangère : une entrée reste lisible après la suppression du compte concerné.
-- Entrées de plus de 12 mois purgées par l'application.
-- À exécuter une fois, AVANT de déployer le code qui l'utilise (sans la table, les
-- événements ne sont plus que dans les logs de l'application).

CREATE TABLE IF NOT EXISTS JournalSecurite (
  id_evenement    BIGINT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  type            VARCHAR(40)      NOT NULL,             -- clé de EVENEMENTS (lib/journal-securite.js)
  id_utilisateur  INT              NULL,                 -- compte à l'origine de l'événement
  id_entreprise   INT              NULL,
  id_cible        INT              NULL,                 -- compte visé (blocage, rôle, retrait…)
  ip              VARCHAR(45)      NULL,
  detail          VARCHAR(500)     NULL,
  created_at      DATETIME(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_journal_date (created_at),
  INDEX idx_journal_type (type, created_at),
  INDEX idx_journal_utilisateur (id_utilisateur, created_at),
  INDEX idx_journal_ip (ip, created_at)
) ENGINE=InnoDB;
