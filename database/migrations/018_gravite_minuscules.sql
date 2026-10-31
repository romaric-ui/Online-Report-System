-- Gravité d'un incident : valeurs en minuscules, comme l'application les envoie
-- (formulaire d'incident, badges HSE, tableau de bord). 008_hse.sql les déclarait
-- en « Mineur / Moyen / Grave / Très Grave », que l'application n'a jamais utilisées.
-- Sans effet sur une base déjà alignée ; sur une base créée avec 008, les valeurs
-- existantes sont converties sans perte.

-- 1. Texte libre le temps de la conversion (un ENUM ne peut pas contenir « Grave » et « grave »)
ALTER TABLE IncidentSecurite MODIFY gravite VARCHAR(20) NOT NULL;

-- 2. Conversion
UPDATE IncidentSecurite SET gravite = 'tres_grave' WHERE gravite IN ('Très Grave', 'tres grave');
UPDATE IncidentSecurite SET gravite = LOWER(gravite) WHERE gravite IN ('mineur', 'moyen', 'grave');

-- 3. Liste définitive
ALTER TABLE IncidentSecurite
  MODIFY gravite ENUM('mineur','moyen','grave','tres_grave') NOT NULL DEFAULT 'moyen';
