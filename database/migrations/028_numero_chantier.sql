-- Numéro de chantier propre à chaque entreprise (constat 5.4 du guide de test) : l'adresse
-- /chantiers/2 désigne le 2e chantier de l'entreprise, affiché CH-002, au lieu de l'identifiant
-- interne commun à toute la plateforme (qui révélait le nombre total de chantiers).
-- Chantier.numero : 1, 2, 3… dans chaque entreprise, unique avec id_entreprise.
-- Entreprise.compteur_chantiers : dernier numéro attribué. Un numéro n'est jamais réattribué,
-- même après la suppression d'un chantier vide (un ancien lien ne mène pas à un autre chantier).
-- Les chantiers existants sont numérotés dans leur ordre de création.
-- À exécuter AVANT de déployer le code qui l'utilise. Reportée dans database/schema.sql.

ALTER TABLE Entreprise ADD COLUMN compteur_chantiers INT UNSIGNED NOT NULL DEFAULT 0;

ALTER TABLE Chantier ADD COLUMN numero INT UNSIGNED NULL AFTER id_entreprise;

UPDATE Chantier c
  JOIN (SELECT id_chantier, ROW_NUMBER() OVER (PARTITION BY id_entreprise ORDER BY id_chantier) AS n FROM Chantier) x
    ON x.id_chantier = c.id_chantier
   SET c.numero = x.n;

UPDATE Entreprise e
   SET e.compteur_chantiers = (SELECT COALESCE(MAX(c.numero), 0) FROM Chantier c WHERE c.id_entreprise = e.id_entreprise);

ALTER TABLE Chantier
  MODIFY numero INT UNSIGNED NOT NULL,
  ADD UNIQUE KEY uk_chantier_numero (id_entreprise, numero);
