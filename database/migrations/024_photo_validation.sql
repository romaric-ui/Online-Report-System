-- Validation des photos de chantier par l'administrateur de l'entreprise.
-- Une photo validée (validee_le renseigné) ne peut plus être supprimée que par l'administrateur ;
-- avant validation, son auteur, l'administrateur et le chef de chantier peuvent la supprimer (lib/photos.js).
-- validee_par est informatif : le verrou est validee_le, conservé même si le compte du valideur est supprimé.
-- À exécuter AVANT de déployer le code qui l'utilise : sans ces colonnes, la liste des photos ne se charge plus.

ALTER TABLE PhotoChantier
  ADD COLUMN validee_par INT NULL AFTER prise_par,
  ADD COLUMN validee_le  DATETIME NULL AFTER validee_par,
  ADD CONSTRAINT fk_photo_validee_par FOREIGN KEY (validee_par) REFERENCES Utilisateur(id_utilisateur) ON DELETE SET NULL;
