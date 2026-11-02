-- Chantiers affectés à un compte de l'entreprise.
-- Le chef de chantier (id_role_entreprise = 2) ne voit et ne gère que les chantiers où il figure ici ;
-- l'admin (1) et le conducteur de travaux (3) voient tous ceux de l'entreprise (lib/droits.js).
-- L'admin affecte les chefs depuis l'onglet Équipe du chantier ; un chef qui crée un chantier y est affecté.
-- À exécuter AVANT de déployer le code qui l'utilise : sans cette table, un chef n'accède à rien.

CREATE TABLE IF NOT EXISTS ChantierMembre (
  id_chantier     INT        NOT NULL,
  id_utilisateur  INT        NOT NULL,
  affecte_par     INT        NULL,
  created_at      TIMESTAMP  DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_chantier, id_utilisateur),
  INDEX idx_chantiermembre_utilisateur (id_utilisateur),
  FOREIGN KEY (id_chantier)    REFERENCES Chantier(id_chantier)       ON DELETE CASCADE,
  FOREIGN KEY (id_utilisateur) REFERENCES Utilisateur(id_utilisateur) ON DELETE CASCADE,
  FOREIGN KEY (affecte_par)    REFERENCES Utilisateur(id_utilisateur) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Reprise : chaque chef de chantier déjà inscrit garde les chantiers qu'il a créés dans son entreprise
INSERT IGNORE INTO ChantierMembre (id_chantier, id_utilisateur)
SELECT c.id_chantier, u.id_utilisateur
FROM Chantier c
JOIN Utilisateur u
  ON u.id_utilisateur = c.created_by
 AND u.id_entreprise = c.id_entreprise
 AND u.id_role_entreprise = 2;
