-- Rapport d'inspection : formulaire complet et rattachement à un chantier.
-- `formulaire` garde les champs du formulaire qui n'ont pas de colonne propre (maître d'ouvrage,
-- centre de travaux, type d'ouvrage, personne rencontrée…) : ils étaient perdus à l'enregistrement.
-- Les rapports existants restent lisibles avec leurs seules colonnes.
-- Pour un membre d'une entreprise, id_entreprise et id_chantier (migrations 001 et 003) sont désormais
-- remplis à la création ; le rapport est validé par un chef affecté au chantier ou par l'admin de l'entreprise.
-- Les rapports des comptes particuliers n'ont plus de statut de validation.
-- À exécuter AVANT de déployer le code qui l'utilise : l'enregistrement d'un rapport écrit cette colonne.

ALTER TABLE Rapport ADD COLUMN formulaire JSON NULL AFTER conclusion;

UPDATE Rapport SET statut = NULL, commentaire_admin = NULL, id_validateur = NULL, date_validation = NULL
WHERE id_entreprise IS NULL;
