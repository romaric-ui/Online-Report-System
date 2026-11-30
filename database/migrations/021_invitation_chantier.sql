-- Chantiers confiés à un chef de chantier dès son invitation.
-- L'admin les choisit en invitant (page Mon équipe, ou onglet Équipe du chantier) ; à l'acceptation,
-- ils sont copiés dans ChantierMembre dans la même transaction que la création du compte.
-- Un chantier supprimé, ou une invitation supprimée, efface la ligne (ON DELETE CASCADE).
-- À exécuter AVANT de déployer le code qui l'utilise : la liste des invitations lit cette table.

CREATE TABLE IF NOT EXISTS InvitationChantier (
  id_invitation  INT  NOT NULL,
  id_chantier    INT  NOT NULL,
  PRIMARY KEY (id_invitation, id_chantier),
  INDEX idx_invitationchantier_chantier (id_chantier),
  FOREIGN KEY (id_invitation) REFERENCES InvitationEntreprise(id_invitation) ON DELETE CASCADE,
  FOREIGN KEY (id_chantier)   REFERENCES Chantier(id_chantier)               ON DELETE CASCADE
) ENGINE=InnoDB;
