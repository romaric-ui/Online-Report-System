-- Clés étrangères et archivage des chantiers : aligne la base locale sur database/schema.sql.
-- La base locale n'avait que 17 des clés étrangères prévues (tables des migrations 001 à 014 sans
-- aucune) : un chantier supprimé y laissait ses tâches, son journal, ses pointages… La base en ligne
-- est installée par schema.sql ; les deux doivent rester identiques.
--
-- Règles (décision de l'utilisateur, traçabilité et obligations légales) :
-- - un compte n'est jamais supprimé : toute donnée qui porte son nom le protège (RESTRICT) ;
-- - un chantier qui a un historique (pointages, dépenses, sorties de matériel, sécurité, journal,
--   photos, documents, rapports) n'est jamais effacé : il sera archivé (supprime_le, supprime_par) ;
--   un chantier vide s'efface avec son contenu de travail (tâches, lots, budget, membres, discussion) ;
-- - un ouvrier pointé ou un matériel déjà sorti ne s'efface pas.
-- 10 clés existantes changent de règle (SET NULL ou CASCADE devenus RESTRICT), dont
-- Rapport.id_utilisateur : un compte supprimé effaçait ses rapports.
--
-- AVANT : exporter la base (sauvegarde), puis lancer database/controles/orphelins.sql pour voir
-- les lignes orphelines que l'étape 2 va effacer ou détacher.
-- À n'exécuter qu'une fois (ADD COLUMN et ADD CONSTRAINT échouent la deuxième fois, sans dégât).
-- À exécuter AVANT de déployer le code qui lit supprime_le.

-- 1. Archivage d'un chantier
ALTER TABLE `Chantier`
  ADD COLUMN `supprime_le` datetime DEFAULT NULL AFTER `is_demo`,
  ADD COLUMN `supprime_par` int DEFAULT NULL AFTER `supprime_le`,
  ADD KEY `idx_chantier_supprime` (`id_entreprise`,`supprime_le`);

-- 2. Lignes orphelines (une table après celles qu'elle vise) : sans ce nettoyage, MySQL refuse
--    de créer les clés
DELETE c FROM `Abonnement` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL;
DELETE c FROM `Abonnement` c LEFT JOIN `Plan` p ON p.`id_plan` = c.`id_plan` WHERE c.`id_plan` IS NOT NULL AND p.`id_plan` IS NULL;
DELETE c FROM `Materiel` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL;
DELETE c FROM `Ouvrier` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL;
UPDATE `Utilisateur` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` SET c.`id_entreprise` = NULL WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL;
UPDATE `Utilisateur` c LEFT JOIN `Role` p ON p.`id_role` = c.`id_role` SET c.`id_role` = NULL WHERE c.`id_role` IS NOT NULL AND p.`id_role` IS NULL;
UPDATE `Utilisateur` c LEFT JOIN `RoleEntreprise` p ON p.`id_role_entreprise` = c.`id_role_entreprise` SET c.`id_role_entreprise` = NULL WHERE c.`id_role_entreprise` IS NOT NULL AND p.`id_role_entreprise` IS NULL;
DELETE c FROM `Chantier` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL;
UPDATE `Chantier` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`created_by` SET c.`created_by` = NULL WHERE c.`created_by` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `InvitationEntreprise` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL;
DELETE c FROM `InvitationEntreprise` c LEFT JOIN `RoleEntreprise` p ON p.`id_role_entreprise` = c.`role_attribue` WHERE c.`role_attribue` IS NOT NULL AND p.`id_role_entreprise` IS NULL;
DELETE c FROM `InvitationEntreprise` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`invite_par` WHERE c.`invite_par` IS NOT NULL AND p.`id_utilisateur` IS NULL;
UPDATE `Message` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`id_utilisateur` SET c.`id_utilisateur` = NULL WHERE c.`id_utilisateur` IS NOT NULL AND p.`id_utilisateur` IS NULL;
UPDATE `Message` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`repondu_par` SET c.`repondu_par` = NULL WHERE c.`repondu_par` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `Notification` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`id_utilisateur` WHERE c.`id_utilisateur` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `otp_verification` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`user_id` WHERE c.`user_id` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `AffectationChantier` c LEFT JOIN `Ouvrier` p ON p.`id_ouvrier` = c.`id_ouvrier` WHERE c.`id_ouvrier` IS NOT NULL AND p.`id_ouvrier` IS NULL;
DELETE c FROM `AffectationChantier` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
DELETE c FROM `AffectationMateriel` c LEFT JOIN `Materiel` p ON p.`id_materiel` = c.`id_materiel` WHERE c.`id_materiel` IS NOT NULL AND p.`id_materiel` IS NULL;
DELETE c FROM `AffectationMateriel` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
UPDATE `AffectationMateriel` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`sorti_par` SET c.`sorti_par` = NULL WHERE c.`sorti_par` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `BudgetChantier` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
DELETE c FROM `ChecklistSecurite` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
DELETE c FROM `ChecklistSecurite` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`remplie_par` WHERE c.`remplie_par` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `Conversation` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
DELETE c FROM `Depense` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
UPDATE `Depense` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`cree_par` SET c.`cree_par` = NULL WHERE c.`cree_par` IS NOT NULL AND p.`id_utilisateur` IS NULL;
UPDATE `Depense` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`valide_par` SET c.`valide_par` = NULL WHERE c.`valide_par` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `DocumentChantier` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
DELETE c FROM `DocumentChantier` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`uploaded_by` WHERE c.`uploaded_by` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `IncidentSecurite` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
DELETE c FROM `IncidentSecurite` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`declare_par` WHERE c.`declare_par` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `Jalon` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
DELETE c FROM `JournalChantier` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
DELETE c FROM `JournalChantier` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`redige_par` WHERE c.`redige_par` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `Lot` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
DELETE c FROM `Pointage` c LEFT JOIN `Ouvrier` p ON p.`id_ouvrier` = c.`id_ouvrier` WHERE c.`id_ouvrier` IS NOT NULL AND p.`id_ouvrier` IS NULL;
DELETE c FROM `Pointage` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
UPDATE `Pointage` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`pointe_par` SET c.`pointe_par` = NULL WHERE c.`pointe_par` IS NOT NULL AND p.`id_utilisateur` IS NULL;
UPDATE `Rapport` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` SET c.`id_entreprise` = NULL WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL;
DELETE c FROM `StockSecurite` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
UPDATE `StockSecurite` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`responsable` SET c.`responsable` = NULL WHERE c.`responsable` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `ChatMessage` c LEFT JOIN `Conversation` p ON p.`id_conversation` = c.`id_conversation` WHERE c.`id_conversation` IS NOT NULL AND p.`id_conversation` IS NULL;
DELETE c FROM `ChatMessage` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`id_utilisateur` WHERE c.`id_utilisateur` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `DonneesFormulaire` c LEFT JOIN `Rapport` p ON p.`id_rapport` = c.`id_rapport` WHERE c.`id_rapport` IS NOT NULL AND p.`id_rapport` IS NULL;
DELETE c FROM `HistoriqueTelechargement` c LEFT JOIN `Rapport` p ON p.`id_rapport` = c.`id_rapport` WHERE c.`id_rapport` IS NOT NULL AND p.`id_rapport` IS NULL;
DELETE c FROM `HistoriqueTelechargement` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`id_utilisateur` WHERE c.`id_utilisateur` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `ImageCouverture` c LEFT JOIN `Rapport` p ON p.`id_rapport` = c.`id_rapport` WHERE c.`id_rapport` IS NOT NULL AND p.`id_rapport` IS NULL;
DELETE c FROM `ItemChecklist` c LEFT JOIN `ChecklistSecurite` p ON p.`id_checklist` = c.`id_checklist` WHERE c.`id_checklist` IS NOT NULL AND p.`id_checklist` IS NULL;
DELETE c FROM `MouvementStock` c LEFT JOIN `StockSecurite` p ON p.`id_stock` = c.`id_stock` WHERE c.`id_stock` IS NOT NULL AND p.`id_stock` IS NULL;
DELETE c FROM `MouvementStock` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`effectue_par` WHERE c.`effectue_par` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `PhotoChantier` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
UPDATE `PhotoChantier` c LEFT JOIN `JournalChantier` p ON p.`id_journal` = c.`id_journal` SET c.`id_journal` = NULL WHERE c.`id_journal` IS NOT NULL AND p.`id_journal` IS NULL;
UPDATE `PhotoChantier` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`prise_par` SET c.`prise_par` = NULL WHERE c.`prise_par` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `Tache` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL;
UPDATE `Tache` c LEFT JOIN `Lot` p ON p.`id_lot` = c.`id_lot` SET c.`id_lot` = NULL WHERE c.`id_lot` IS NOT NULL AND p.`id_lot` IS NULL;
UPDATE `Tache` c LEFT JOIN `Tache` p ON p.`id_tache` = c.`parent_id` SET c.`parent_id` = NULL WHERE c.`parent_id` IS NOT NULL AND p.`id_tache` IS NULL;
UPDATE `Tache` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`assignee_a` SET c.`assignee_a` = NULL WHERE c.`assignee_a` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `VerificationPeriodique` c LEFT JOIN `StockSecurite` p ON p.`id_stock` = c.`id_stock` WHERE c.`id_stock` IS NOT NULL AND p.`id_stock` IS NULL;
DELETE c FROM `VerificationPeriodique` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`verificateur` WHERE c.`verificateur` IS NOT NULL AND p.`id_utilisateur` IS NULL;
DELETE c FROM `DependanceTache` c LEFT JOIN `Tache` p ON p.`id_tache` = c.`id_predecesseur` WHERE c.`id_predecesseur` IS NOT NULL AND p.`id_tache` IS NULL;
DELETE c FROM `DependanceTache` c LEFT JOIN `Tache` p ON p.`id_tache` = c.`id_successeur` WHERE c.`id_successeur` IS NOT NULL AND p.`id_tache` IS NULL;


-- 3. Clés existantes dont la règle change : retirées ici, recréées à l'étape 4 sous le même nom
ALTER TABLE `ChantierMembre`
  DROP FOREIGN KEY `chantiermembre_ibfk_3`;
ALTER TABLE `PhotoChantier`
  DROP FOREIGN KEY `fk_photo_validee_par`;
ALTER TABLE `PointageHistorique`
  DROP FOREIGN KEY `pointagehistorique_ibfk_2`,
  DROP FOREIGN KEY `pointagehistorique_ibfk_3`;
ALTER TABLE `Rapport`
  DROP FOREIGN KEY `rapport_ibfk_1`,
  DROP FOREIGN KEY `rapport_ibfk_2`,
  DROP FOREIGN KEY `rapport_ibfk_3`;
ALTER TABLE `RapportChantier`
  DROP FOREIGN KEY `rapportchantier_ibfk_1`,
  DROP FOREIGN KEY `rapportchantier_ibfk_2`,
  DROP FOREIGN KEY `rapportchantier_ibfk_3`;


-- 4. Clés étrangères (nouvelles et recréées)
ALTER TABLE `Abonnement`
  ADD CONSTRAINT `fk_abonnement_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_abonnement_id_plan` FOREIGN KEY (`id_plan`) REFERENCES `Plan` (`id_plan`) ON DELETE RESTRICT;

ALTER TABLE `AffectationChantier`
  ADD CONSTRAINT `fk_affectationchantier_id_ouvrier` FOREIGN KEY (`id_ouvrier`) REFERENCES `Ouvrier` (`id_ouvrier`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_affectationchantier_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE;

ALTER TABLE `AffectationMateriel`
  ADD CONSTRAINT `fk_affectationmateriel_id_materiel` FOREIGN KEY (`id_materiel`) REFERENCES `Materiel` (`id_materiel`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_affectationmateriel_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_affectationmateriel_sorti_par` FOREIGN KEY (`sorti_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `BudgetChantier`
  ADD CONSTRAINT `fk_budgetchantier_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE;

ALTER TABLE `Chantier`
  ADD CONSTRAINT `fk_chantier_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_chantier_created_by` FOREIGN KEY (`created_by`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_chantier_supprime_par` FOREIGN KEY (`supprime_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `ChantierMembre`
  ADD CONSTRAINT `chantiermembre_ibfk_3` FOREIGN KEY (`affecte_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `ChatMessage`
  ADD CONSTRAINT `fk_chatmessage_id_conversation` FOREIGN KEY (`id_conversation`) REFERENCES `Conversation` (`id_conversation`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_chatmessage_id_utilisateur` FOREIGN KEY (`id_utilisateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `ChecklistSecurite`
  ADD CONSTRAINT `fk_checklistsecurite_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_checklistsecurite_remplie_par` FOREIGN KEY (`remplie_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `Conversation`
  ADD CONSTRAINT `fk_conversation_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE;

ALTER TABLE `DependanceTache`
  ADD CONSTRAINT `fk_dependancetache_id_predecesseur` FOREIGN KEY (`id_predecesseur`) REFERENCES `Tache` (`id_tache`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_dependancetache_id_successeur` FOREIGN KEY (`id_successeur`) REFERENCES `Tache` (`id_tache`) ON DELETE CASCADE;

ALTER TABLE `Depense`
  ADD CONSTRAINT `fk_depense_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_depense_cree_par` FOREIGN KEY (`cree_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_depense_valide_par` FOREIGN KEY (`valide_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `DocumentChantier`
  ADD CONSTRAINT `fk_documentchantier_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_documentchantier_uploaded_by` FOREIGN KEY (`uploaded_by`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `DonneesFormulaire`
  ADD CONSTRAINT `fk_donneesformulaire_id_rapport` FOREIGN KEY (`id_rapport`) REFERENCES `Rapport` (`id_rapport`) ON DELETE CASCADE;

ALTER TABLE `HistoriqueTelechargement`
  ADD CONSTRAINT `fk_historiquetelechargement_id_rapport` FOREIGN KEY (`id_rapport`) REFERENCES `Rapport` (`id_rapport`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_historiquetelechargement_id_utilisateur` FOREIGN KEY (`id_utilisateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `ImageCouverture`
  ADD CONSTRAINT `fk_imagecouverture_id_rapport` FOREIGN KEY (`id_rapport`) REFERENCES `Rapport` (`id_rapport`) ON DELETE CASCADE;

ALTER TABLE `IncidentSecurite`
  ADD CONSTRAINT `fk_incidentsecurite_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_incidentsecurite_declare_par` FOREIGN KEY (`declare_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `InvitationEntreprise`
  ADD CONSTRAINT `fk_invitationentreprise_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_invitationentreprise_role_attribue` FOREIGN KEY (`role_attribue`) REFERENCES `RoleEntreprise` (`id_role_entreprise`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_invitationentreprise_invite_par` FOREIGN KEY (`invite_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `ItemChecklist`
  ADD CONSTRAINT `fk_itemchecklist_id_checklist` FOREIGN KEY (`id_checklist`) REFERENCES `ChecklistSecurite` (`id_checklist`) ON DELETE CASCADE;

ALTER TABLE `Jalon`
  ADD CONSTRAINT `fk_jalon_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE;

ALTER TABLE `JournalChantier`
  ADD CONSTRAINT `fk_journalchantier_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_journalchantier_redige_par` FOREIGN KEY (`redige_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `Lot`
  ADD CONSTRAINT `fk_lot_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE;

ALTER TABLE `Materiel`
  ADD CONSTRAINT `fk_materiel_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT;

ALTER TABLE `Message`
  ADD CONSTRAINT `fk_message_id_utilisateur` FOREIGN KEY (`id_utilisateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_message_repondu_par` FOREIGN KEY (`repondu_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `MouvementStock`
  ADD CONSTRAINT `fk_mouvementstock_id_stock` FOREIGN KEY (`id_stock`) REFERENCES `StockSecurite` (`id_stock`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_mouvementstock_effectue_par` FOREIGN KEY (`effectue_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `Notification`
  ADD CONSTRAINT `fk_notification_id_utilisateur` FOREIGN KEY (`id_utilisateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE CASCADE;

ALTER TABLE `otp_verification`
  ADD CONSTRAINT `fk_otp_verification_user_id` FOREIGN KEY (`user_id`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE CASCADE;

ALTER TABLE `Ouvrier`
  ADD CONSTRAINT `fk_ouvrier_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT;

ALTER TABLE `PhotoChantier`
  ADD CONSTRAINT `fk_photochantier_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_photochantier_id_journal` FOREIGN KEY (`id_journal`) REFERENCES `JournalChantier` (`id_journal`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_photochantier_prise_par` FOREIGN KEY (`prise_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_photo_validee_par` FOREIGN KEY (`validee_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `Pointage`
  ADD CONSTRAINT `fk_pointage_id_ouvrier` FOREIGN KEY (`id_ouvrier`) REFERENCES `Ouvrier` (`id_ouvrier`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_pointage_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_pointage_pointe_par` FOREIGN KEY (`pointe_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `PointageHistorique`
  ADD CONSTRAINT `pointagehistorique_ibfk_2` FOREIGN KEY (`pointe_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  ADD CONSTRAINT `pointagehistorique_ibfk_3` FOREIGN KEY (`modifie_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `Rapport`
  ADD CONSTRAINT `fk_rapport_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT,
  ADD CONSTRAINT `rapport_ibfk_1` FOREIGN KEY (`id_utilisateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  ADD CONSTRAINT `rapport_ibfk_2` FOREIGN KEY (`id_validateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  ADD CONSTRAINT `rapport_ibfk_3` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT;

ALTER TABLE `RapportChantier`
  ADD CONSTRAINT `rapportchantier_ibfk_1` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  ADD CONSTRAINT `rapportchantier_ibfk_2` FOREIGN KEY (`id_auteur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  ADD CONSTRAINT `rapportchantier_ibfk_3` FOREIGN KEY (`id_validateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `StockSecurite`
  ADD CONSTRAINT `fk_stocksecurite_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_stocksecurite_responsable` FOREIGN KEY (`responsable`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `Tache`
  ADD CONSTRAINT `fk_tache_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_tache_id_lot` FOREIGN KEY (`id_lot`) REFERENCES `Lot` (`id_lot`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_tache_parent_id` FOREIGN KEY (`parent_id`) REFERENCES `Tache` (`id_tache`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_tache_assignee_a` FOREIGN KEY (`assignee_a`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;

ALTER TABLE `Utilisateur`
  ADD CONSTRAINT `fk_utilisateur_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_utilisateur_id_role` FOREIGN KEY (`id_role`) REFERENCES `Role` (`id_role`) ON DELETE RESTRICT,
  ADD CONSTRAINT `fk_utilisateur_id_role_entreprise` FOREIGN KEY (`id_role_entreprise`) REFERENCES `RoleEntreprise` (`id_role_entreprise`) ON DELETE RESTRICT;

ALTER TABLE `VerificationPeriodique`
  ADD CONSTRAINT `fk_verificationperiodique_id_stock` FOREIGN KEY (`id_stock`) REFERENCES `StockSecurite` (`id_stock`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_verificationperiodique_verificateur` FOREIGN KEY (`verificateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT;
