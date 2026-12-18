-- ============================================================
-- PROJECTRA : installation complète de la base (structure actuelle)
-- ============================================================
-- À exécuter sur une base VIDE (MariaDB ou MySQL 8), par exemple dans phpMyAdmin :
-- sélectionner la base (Hostinger : u156234646_projectra), onglet SQL ou Importer.
-- Le script ne crée pas la base et ne contient aucun compte : l'administrateur se crée
-- ensuite avec scripts/create-admin.js.
--
-- Ce fichier décrit la base telle qu'elle doit être aujourd'hui ; les migrations de
-- database/migrations/ en gardent l'historique. Toute nouvelle migration s'y reporte aussi :
-- la base locale (migrations) et la base en ligne (ce script) doivent rester identiques.
--
-- Clés étrangères :
-- RESTRICT : historique à conserver (traçabilité, obligations légales). Un compte n'est jamais
--            supprimé ; un chantier qui a un historique est archivé (supprime_le), jamais effacé ;
--            un ouvrier pointé ou un matériel déjà sorti ne s'efface pas.
-- CASCADE  : contenu de travail d'un chantier vide (tâches, lots, budget, membres, discussion)
--            et données techniques d'un compte (jetons, codes, notifications).
-- SET NULL : lien facultatif interne (tâche sans lot, photo sans entrée de journal).
-- Tables gardées sans usage dans le code (choix de l'utilisateur) : RoleEntrepriseRef,
-- DonneesFormulaire, ImageCouverture, HistoriqueTelechargement.
-- ============================================================

SET NAMES utf8mb4;
-- Les tables sont créées par ordre alphabétique : les clés sont vérifiées une fois tout créé
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE `Abonnement` (
  `id_abonnement` int NOT NULL AUTO_INCREMENT,
  `id_entreprise` int NOT NULL,
  `id_plan` int NOT NULL,
  `statut` enum('essai','actif','expire','annule','impaye') DEFAULT 'essai',
  `date_debut` date NOT NULL,
  `date_fin` date DEFAULT NULL,
  `date_essai_fin` date DEFAULT NULL,
  `periode` enum('mensuel','annuel') DEFAULT 'mensuel',
  `stripe_customer_id` varchar(255) DEFAULT NULL,
  `stripe_subscription_id` varchar(255) DEFAULT NULL,
  `stripe_price_id` varchar(255) DEFAULT NULL,
  `derniere_facture` date DEFAULT NULL,
  `prochaine_facture` date DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_abonnement`),
  UNIQUE KEY `id_entreprise` (`id_entreprise`),
  KEY `id_plan` (`id_plan`),
  KEY `idx_abonnement_entreprise` (`id_entreprise`),
  KEY `idx_abonnement_statut` (`statut`),
  KEY `idx_abonnement_stripe` (`stripe_subscription_id`(250)),
  CONSTRAINT `fk_abonnement_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT,
  CONSTRAINT `fk_abonnement_id_plan` FOREIGN KEY (`id_plan`) REFERENCES `Plan` (`id_plan`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `AffectationChantier` (
  `id_affectation` int NOT NULL AUTO_INCREMENT,
  `id_ouvrier` int NOT NULL,
  `id_chantier` int NOT NULL,
  `date_debut` date NOT NULL,
  `date_fin` date DEFAULT NULL,
  `role_chantier` varchar(100) DEFAULT NULL,
  `actif` tinyint(1) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_affectation`),
  KEY `id_ouvrier` (`id_ouvrier`),
  KEY `idx_affectation_chantier` (`id_chantier`),
  CONSTRAINT `fk_affectationchantier_id_ouvrier` FOREIGN KEY (`id_ouvrier`) REFERENCES `Ouvrier` (`id_ouvrier`) ON DELETE CASCADE,
  CONSTRAINT `fk_affectationchantier_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `AffectationMateriel` (
  `id_affectation` int NOT NULL AUTO_INCREMENT,
  `id_materiel` int NOT NULL,
  `id_chantier` int NOT NULL,
  `date_sortie` date NOT NULL,
  `date_retour_prevue` date DEFAULT NULL,
  `date_retour` date DEFAULT NULL,
  `etat_sortie` varchar(20) DEFAULT NULL,
  `etat_retour` varchar(20) DEFAULT NULL,
  `sorti_par` int DEFAULT NULL,
  `notes` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_affectation`),
  KEY `sorti_par` (`sorti_par`),
  KEY `idx_affmat_materiel` (`id_materiel`),
  KEY `idx_affmat_chantier` (`id_chantier`),
  CONSTRAINT `fk_affectationmateriel_id_materiel` FOREIGN KEY (`id_materiel`) REFERENCES `Materiel` (`id_materiel`) ON DELETE RESTRICT,
  CONSTRAINT `fk_affectationmateriel_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  CONSTRAINT `fk_affectationmateriel_sorti_par` FOREIGN KEY (`sorti_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `BudgetChantier` (
  `id_budget` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `budget_total` decimal(15,2) NOT NULL,
  `devise` varchar(10) DEFAULT 'EUR',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_budget`),
  UNIQUE KEY `id_chantier` (`id_chantier`),
  CONSTRAINT `fk_budgetchantier_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Chantier` (
  `id_chantier` int NOT NULL AUTO_INCREMENT,
  `id_entreprise` int NOT NULL,
  `numero` int unsigned NOT NULL,
  `nom` varchar(255) NOT NULL,
  `reference` varchar(50) DEFAULT NULL,
  `description` text,
  `client_nom` varchar(255) DEFAULT NULL,
  `client_telephone` varchar(20) DEFAULT NULL,
  `client_email` varchar(255) DEFAULT NULL,
  `adresse` text,
  `ville` varchar(100) DEFAULT NULL,
  `pays` varchar(100) DEFAULT 'France',
  `latitude` decimal(10,8) DEFAULT NULL,
  `longitude` decimal(11,8) DEFAULT NULL,
  `date_debut` date DEFAULT NULL,
  `date_fin_prevue` date DEFAULT NULL,
  `date_fin_reelle` date DEFAULT NULL,
  `statut` enum('planifie','en_cours','en_pause','termine','annule') DEFAULT 'planifie',
  `progression` decimal(5,2) DEFAULT '0.00',
  `budget_prevu` decimal(15,2) DEFAULT '0.00',
  `image_url` varchar(500) DEFAULT NULL,
  `created_by` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `is_demo` tinyint(1) NOT NULL DEFAULT '0',
  `supprime_le` datetime DEFAULT NULL,
  `supprime_par` int DEFAULT NULL,
  PRIMARY KEY (`id_chantier`),
  UNIQUE KEY `uk_chantier_numero` (`id_entreprise`,`numero`),
  KEY `created_by` (`created_by`),
  KEY `idx_chantier_entreprise` (`id_entreprise`),
  KEY `idx_chantier_statut` (`statut`),
  KEY `idx_chantier_supprime` (`id_entreprise`,`supprime_le`),
  CONSTRAINT `fk_chantier_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT,
  CONSTRAINT `fk_chantier_created_by` FOREIGN KEY (`created_by`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  CONSTRAINT `fk_chantier_supprime_par` FOREIGN KEY (`supprime_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `ChantierMembre` (
  `id_chantier` int NOT NULL,
  `id_utilisateur` int NOT NULL,
  `affecte_par` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_chantier`,`id_utilisateur`),
  KEY `idx_chantiermembre_utilisateur` (`id_utilisateur`),
  KEY `affecte_par` (`affecte_par`),
  CONSTRAINT `chantiermembre_ibfk_1` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE,
  CONSTRAINT `chantiermembre_ibfk_2` FOREIGN KEY (`id_utilisateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE CASCADE,
  CONSTRAINT `chantiermembre_ibfk_3` FOREIGN KEY (`affecte_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Migration 027 : modifications et changements de statut d'un chantier, avec leur auteur
CREATE TABLE `ChantierHistorique` (
  `id_historique` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `action` enum('modification','demarrer','pause','reprendre','terminer','annuler','rouvrir') NOT NULL,
  `changements` json NOT NULL,
  `modifie_par` int NOT NULL,
  `modifie_le` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_historique`),
  KEY `idx_chantierhistorique_chantier` (`id_chantier`,`modifie_le`),
  KEY `modifie_par` (`modifie_par`),
  CONSTRAINT `fk_chantierhistorique_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE,
  CONSTRAINT `fk_chantierhistorique_modifie_par` FOREIGN KEY (`modifie_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Migration 027 : périodes de pause d'un chantier (pointage refusé de debut inclus à fin exclue)
CREATE TABLE `ChantierPause` (
  `id_pause` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `debut` date NOT NULL,
  `fin` date DEFAULT NULL,
  `motif` enum('intemperies','paiement_client','materiaux','autorisation','decision_client','autre') NOT NULL,
  `detail` varchar(255) DEFAULT NULL,
  `reprise_prevue` date DEFAULT NULL,
  `mise_par` int NOT NULL,
  `reprise_par` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_pause`),
  KEY `idx_chantierpause_chantier` (`id_chantier`,`debut`),
  KEY `mise_par` (`mise_par`),
  KEY `reprise_par` (`reprise_par`),
  CONSTRAINT `fk_chantierpause_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE,
  CONSTRAINT `fk_chantierpause_mise_par` FOREIGN KEY (`mise_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  CONSTRAINT `fk_chantierpause_reprise_par` FOREIGN KEY (`reprise_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `ChatMessage` (
  `id_message` int NOT NULL AUTO_INCREMENT,
  `id_conversation` int NOT NULL,
  `id_utilisateur` int NOT NULL,
  `contenu` text NOT NULL,
  `type_message` enum('texte','photo','document') DEFAULT 'texte',
  `fichier_url` varchar(500) DEFAULT NULL,
  `lu` tinyint(1) DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_message`),
  KEY `id_utilisateur` (`id_utilisateur`),
  KEY `idx_message_conversation` (`id_conversation`),
  KEY `idx_message_date` (`created_at`),
  CONSTRAINT `fk_chatmessage_id_conversation` FOREIGN KEY (`id_conversation`) REFERENCES `Conversation` (`id_conversation`) ON DELETE CASCADE,
  CONSTRAINT `fk_chatmessage_id_utilisateur` FOREIGN KEY (`id_utilisateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `ChecklistSecurite` (
  `id_checklist` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `date_checklist` date NOT NULL,
  `type_checklist` enum('quotidienne','ouverture','specifique','audit') NOT NULL DEFAULT 'quotidienne',
  `remplie_par` int NOT NULL,
  `score` decimal(5,2) DEFAULT NULL,
  `statut` enum('en_cours','complete','non_conforme') DEFAULT 'en_cours',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_checklist`),
  KEY `remplie_par` (`remplie_par`),
  KEY `idx_checklist_chantier` (`id_chantier`),
  CONSTRAINT `fk_checklistsecurite_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  CONSTRAINT `fk_checklistsecurite_remplie_par` FOREIGN KEY (`remplie_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Conversation` (
  `id_conversation` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `titre` varchar(255) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_conversation`),
  KEY `idx_conversation_chantier` (`id_chantier`),
  CONSTRAINT `fk_conversation_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `DependanceTache` (
  `id_dependance` int NOT NULL AUTO_INCREMENT,
  `id_predecesseur` int NOT NULL,
  `id_successeur` int NOT NULL,
  `type_lien` enum('FS','FF','SS','SF') DEFAULT 'FS',
  `delai_jours` int DEFAULT '0',
  PRIMARY KEY (`id_dependance`),
  UNIQUE KEY `unique_dep` (`id_predecesseur`,`id_successeur`),
  KEY `id_successeur` (`id_successeur`),
  CONSTRAINT `fk_dependancetache_id_predecesseur` FOREIGN KEY (`id_predecesseur`) REFERENCES `Tache` (`id_tache`) ON DELETE CASCADE,
  CONSTRAINT `fk_dependancetache_id_successeur` FOREIGN KEY (`id_successeur`) REFERENCES `Tache` (`id_tache`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Depense` (
  `id_depense` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `libelle` varchar(255) NOT NULL,
  `montant` decimal(15,2) NOT NULL,
  `date_depense` date NOT NULL,
  `categorie` enum('materiaux','main_oeuvre','location','sous_traitance','transport','autre') NOT NULL DEFAULT 'autre',
  `fournisseur` varchar(255) DEFAULT NULL,
  `justificatif_url` varchar(500) DEFAULT NULL,
  `statut` enum('en_attente','validee','rejetee') DEFAULT 'en_attente',
  `cree_par` int DEFAULT NULL,
  `valide_par` int DEFAULT NULL,
  `notes` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_depense`),
  KEY `cree_par` (`cree_par`),
  KEY `valide_par` (`valide_par`),
  KEY `idx_depense_chantier` (`id_chantier`),
  KEY `idx_depense_categorie` (`categorie`),
  KEY `idx_depense_date` (`date_depense`),
  CONSTRAINT `fk_depense_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  CONSTRAINT `fk_depense_cree_par` FOREIGN KEY (`cree_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  CONSTRAINT `fk_depense_valide_par` FOREIGN KEY (`valide_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `DocumentChantier` (
  `id_document` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `nom_fichier` varchar(255) NOT NULL,
  `nom_original` varchar(255) NOT NULL,
  `chemin_fichier` varchar(500) NOT NULL,
  `type_mime` varchar(100) DEFAULT NULL,
  `taille_fichier` int DEFAULT NULL,
  `categorie` enum('plan','contrat','devis','facture','permis','pv_reception','rapport','autre') NOT NULL DEFAULT 'autre',
  `description` text,
  `version` int DEFAULT '1',
  `uploaded_by` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_document`),
  KEY `uploaded_by` (`uploaded_by`),
  KEY `idx_document_chantier` (`id_chantier`),
  KEY `idx_document_categorie` (`categorie`),
  CONSTRAINT `fk_documentchantier_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  CONSTRAINT `fk_documentchantier_uploaded_by` FOREIGN KEY (`uploaded_by`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `DonneesFormulaire` (
  `id_donnee` int NOT NULL AUTO_INCREMENT,
  `id_rapport` int NOT NULL,
  `champ` varchar(100) NOT NULL,
  `valeur` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_donnee`),
  KEY `id_rapport` (`id_rapport`),
  CONSTRAINT `fk_donneesformulaire_id_rapport` FOREIGN KEY (`id_rapport`) REFERENCES `Rapport` (`id_rapport`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Entreprise` (
  `id_entreprise` int NOT NULL AUTO_INCREMENT,
  `nom` varchar(255) NOT NULL,
  `slug` varchar(100) NOT NULL,
  `logo_url` varchar(500) DEFAULT NULL,
  `pays` varchar(100) DEFAULT 'Bénin',
  `devise` varchar(10) DEFAULT 'XOF',
  `telephone` varchar(20) DEFAULT NULL,
  `email_contact` varchar(255) DEFAULT NULL,
  `adresse` text,
  `actif` tinyint(1) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `couleur_principale` varchar(7) NOT NULL DEFAULT '#2563eb',
  `pied_page_rapport` varchar(255) DEFAULT NULL,
  `site_web` varchar(255) DEFAULT NULL,
  `compteur_chantiers` int unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`id_entreprise`),
  UNIQUE KEY `slug` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `HistoriqueTelechargement` (
  `id_historique` int NOT NULL AUTO_INCREMENT,
  `id_rapport` int NOT NULL,
  `id_utilisateur` int NOT NULL,
  `type_export` enum('pdf','excel','word') DEFAULT 'pdf',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_historique`),
  KEY `id_rapport` (`id_rapport`),
  KEY `id_utilisateur` (`id_utilisateur`),
  CONSTRAINT `fk_historiquetelechargement_id_rapport` FOREIGN KEY (`id_rapport`) REFERENCES `Rapport` (`id_rapport`) ON DELETE CASCADE,
  CONSTRAINT `fk_historiquetelechargement_id_utilisateur` FOREIGN KEY (`id_utilisateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `ImageCouverture` (
  `id_image` int NOT NULL AUTO_INCREMENT,
  `id_rapport` int NOT NULL,
  `url` varchar(500) NOT NULL,
  `legende` varchar(255) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_image`),
  KEY `id_rapport` (`id_rapport`),
  CONSTRAINT `fk_imagecouverture_id_rapport` FOREIGN KEY (`id_rapport`) REFERENCES `Rapport` (`id_rapport`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `IncidentSecurite` (
  `id_incident` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `type_incident` enum('accident','presqu_accident','situation_dangereuse') NOT NULL,
  `gravite` enum('mineur','moyen','grave','tres_grave') NOT NULL DEFAULT 'moyen',
  `date_incident` datetime NOT NULL,
  `lieu` text,
  `description` text NOT NULL,
  `victimes` text,
  `temoins` text,
  `causes` text,
  `mesures_immediates` text,
  `actions_correctives` text,
  `jours_arret` int DEFAULT '0',
  `declare_par` int NOT NULL,
  `statut` enum('declare','en_enquete','clos') DEFAULT 'declare',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_incident`),
  KEY `declare_par` (`declare_par`),
  KEY `idx_incident_chantier` (`id_chantier`),
  CONSTRAINT `fk_incidentsecurite_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  CONSTRAINT `fk_incidentsecurite_declare_par` FOREIGN KEY (`declare_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `InvitationChantier` (
  `id_invitation` int NOT NULL,
  `id_chantier` int NOT NULL,
  PRIMARY KEY (`id_invitation`,`id_chantier`),
  KEY `idx_invitationchantier_chantier` (`id_chantier`),
  CONSTRAINT `invitationchantier_ibfk_1` FOREIGN KEY (`id_invitation`) REFERENCES `InvitationEntreprise` (`id_invitation`) ON DELETE CASCADE,
  CONSTRAINT `invitationchantier_ibfk_2` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `InvitationEntreprise` (
  `id_invitation` int NOT NULL AUTO_INCREMENT,
  `id_entreprise` int NOT NULL,
  `email` varchar(255) NOT NULL,
  `role_attribue` int NOT NULL DEFAULT '4',
  `code_invitation` varchar(100) NOT NULL,
  `invite_par` int NOT NULL,
  `statut` enum('en_attente','acceptee','expiree','annulee') DEFAULT 'en_attente',
  `date_expiration` datetime NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_invitation`),
  UNIQUE KEY `code_invitation` (`code_invitation`),
  KEY `invite_par` (`invite_par`),
  KEY `idx_invitation_code` (`code_invitation`),
  KEY `idx_invitation_email` (`email`(250)),
  KEY `idx_invitation_entreprise` (`id_entreprise`),
  CONSTRAINT `fk_invitationentreprise_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT,
  CONSTRAINT `fk_invitationentreprise_role_attribue` FOREIGN KEY (`role_attribue`) REFERENCES `RoleEntreprise` (`id_role_entreprise`) ON DELETE RESTRICT,
  CONSTRAINT `fk_invitationentreprise_invite_par` FOREIGN KEY (`invite_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `ItemChecklist` (
  `id_item` int NOT NULL AUTO_INCREMENT,
  `id_checklist` int NOT NULL,
  `question` text NOT NULL,
  `categorie` varchar(100) DEFAULT NULL,
  `reponse` enum('conforme','non_conforme','non_applicable') DEFAULT 'non_applicable',
  `commentaire` text,
  `photo_url` varchar(500) DEFAULT NULL,
  `action_corrective` text,
  PRIMARY KEY (`id_item`),
  KEY `idx_item_checklist` (`id_checklist`),
  CONSTRAINT `fk_itemchecklist_id_checklist` FOREIGN KEY (`id_checklist`) REFERENCES `ChecklistSecurite` (`id_checklist`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Jalon` (
  `id_jalon` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `nom` varchar(255) NOT NULL,
  `date_prevue` date NOT NULL,
  `date_reelle` date DEFAULT NULL,
  `statut` enum('a_venir','atteint','en_retard') DEFAULT 'a_venir',
  `description` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_jalon`),
  KEY `id_chantier` (`id_chantier`),
  CONSTRAINT `fk_jalon_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `JetonConnexion` (
  `id` int NOT NULL AUTO_INCREMENT,
  `id_utilisateur` int NOT NULL,
  `jeton_hash` char(64) NOT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_jeton_hash` (`jeton_hash`),
  KEY `id_utilisateur` (`id_utilisateur`),
  KEY `idx_expires` (`expires_at`),
  CONSTRAINT `jetonconnexion_ibfk_1` FOREIGN KEY (`id_utilisateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `JournalChantier` (
  `id_journal` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `date_journal` date NOT NULL,
  `meteo` varchar(50) DEFAULT NULL,
  `resume` text,
  `travaux_realises` text,
  `problemes` text,
  `decisions` text,
  `observations` text,
  `redige_par` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_journal`),
  UNIQUE KEY `unique_journal` (`id_chantier`,`date_journal`),
  KEY `redige_par` (`redige_par`),
  KEY `idx_journal_chantier` (`id_chantier`),
  CONSTRAINT `fk_journalchantier_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  CONSTRAINT `fk_journalchantier_redige_par` FOREIGN KEY (`redige_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `JournalSecurite` (
  `id_evenement` bigint UNSIGNED NOT NULL AUTO_INCREMENT,
  `type` varchar(40) NOT NULL,
  `id_utilisateur` int DEFAULT NULL,
  `id_entreprise` int DEFAULT NULL,
  `id_cible` int DEFAULT NULL,
  `ip` varchar(45) DEFAULT NULL,
  `detail` varchar(500) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id_evenement`),
  KEY `idx_journal_date` (`created_at`),
  KEY `idx_journal_type` (`type`,`created_at`),
  KEY `idx_journal_utilisateur` (`id_utilisateur`,`created_at`),
  KEY `idx_journal_ip` (`ip`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `LimiteTentative` (
  `cle_hash` char(64) NOT NULL,
  `compteur` int UNSIGNED NOT NULL DEFAULT '0',
  `fin_fenetre` datetime(3) NOT NULL,
  PRIMARY KEY (`cle_hash`),
  KEY `idx_fin_fenetre` (`fin_fenetre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Lot` (
  `id_lot` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `nom` varchar(255) NOT NULL,
  `description` text,
  `ordre` int DEFAULT '0',
  `progression` decimal(5,2) DEFAULT '0.00',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_lot`),
  KEY `id_chantier` (`id_chantier`),
  CONSTRAINT `fk_lot_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Materiel` (
  `id_materiel` int NOT NULL AUTO_INCREMENT,
  `id_entreprise` int NOT NULL,
  `nom` varchar(255) NOT NULL,
  `categorie` enum('outil','engin','echafaudage','protection','mesure','autre') NOT NULL DEFAULT 'autre',
  `reference` varchar(100) DEFAULT NULL,
  `numero_serie` varchar(100) DEFAULT NULL,
  `marque` varchar(100) DEFAULT NULL,
  `etat` enum('neuf','bon','usage','a_reparer','hors_service') DEFAULT 'bon',
  `date_achat` date DEFAULT NULL,
  `prix_achat` decimal(15,2) DEFAULT NULL,
  `date_prochaine_maintenance` date DEFAULT NULL,
  `localisation` varchar(255) DEFAULT NULL,
  `notes` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_materiel`),
  KEY `idx_materiel_entreprise` (`id_entreprise`),
  CONSTRAINT `fk_materiel_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Message` (
  `id_message` int NOT NULL AUTO_INCREMENT,
  `id_utilisateur` int DEFAULT NULL,
  `email` varchar(255) DEFAULT NULL,
  `sujet` varchar(255) DEFAULT NULL,
  `contenu` text NOT NULL,
  `statut` enum('non_lu','lu','repondu') DEFAULT 'non_lu',
  `reponse` text,
  `repondu_par` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `date_creation` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_message`),
  KEY `id_utilisateur` (`id_utilisateur`),
  KEY `repondu_par` (`repondu_par`),
  CONSTRAINT `fk_message_id_utilisateur` FOREIGN KEY (`id_utilisateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  CONSTRAINT `fk_message_repondu_par` FOREIGN KEY (`repondu_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `MouvementStock` (
  `id_mouvement` int NOT NULL AUTO_INCREMENT,
  `id_stock` int NOT NULL,
  `type_mouvement` enum('entree','sortie','transfert','rebut') NOT NULL,
  `quantite` int NOT NULL,
  `motif` varchar(255) DEFAULT NULL,
  `destination` varchar(255) DEFAULT NULL,
  `effectue_par` int NOT NULL,
  `date_mouvement` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_mouvement`),
  KEY `effectue_par` (`effectue_par`),
  KEY `idx_mouvement_stock` (`id_stock`),
  CONSTRAINT `fk_mouvementstock_id_stock` FOREIGN KEY (`id_stock`) REFERENCES `StockSecurite` (`id_stock`) ON DELETE CASCADE,
  CONSTRAINT `fk_mouvementstock_effectue_par` FOREIGN KEY (`effectue_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Notification` (
  `id_notification` int NOT NULL AUTO_INCREMENT,
  `id_utilisateur` int NOT NULL,
  `type_notification` varchar(100) NOT NULL,
  `titre` varchar(255) NOT NULL,
  `contenu` text,
  `lien` varchar(500) DEFAULT NULL,
  `lu` tinyint(1) DEFAULT '0',
  `date_creation` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `date_lecture` datetime DEFAULT NULL,
  PRIMARY KEY (`id_notification`),
  KEY `idx_notif_utilisateur` (`id_utilisateur`),
  CONSTRAINT `fk_notification_id_utilisateur` FOREIGN KEY (`id_utilisateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `otp_verification` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `email` varchar(191) NOT NULL,
  `otp_code` varchar(10) NOT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `tentatives` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `fk_otp_verification_user_id` FOREIGN KEY (`user_id`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Ouvrier` (
  `id_ouvrier` int NOT NULL AUTO_INCREMENT,
  `id_entreprise` int NOT NULL,
  `nom` varchar(100) NOT NULL,
  `prenom` varchar(100) DEFAULT NULL,
  `telephone` varchar(20) DEFAULT NULL,
  `email` varchar(255) DEFAULT NULL,
  `poste` varchar(100) DEFAULT NULL,
  `specialite` varchar(100) DEFAULT NULL,
  `taux_horaire` decimal(10,2) DEFAULT '0.00',
  `statut` enum('actif','inactif','en_conge') DEFAULT 'actif',
  `photo_url` varchar(500) DEFAULT NULL,
  `date_embauche` date DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_ouvrier`),
  KEY `idx_ouvrier_entreprise` (`id_entreprise`),
  CONSTRAINT `fk_ouvrier_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `PasswordReset` (
  `id` int NOT NULL AUTO_INCREMENT,
  `id_utilisateur` int NOT NULL,
  `code` varchar(6) NOT NULL,
  `email` varchar(255) NOT NULL,
  `expires_at` datetime NOT NULL,
  `used` tinyint(1) DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `tentatives` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `id_utilisateur` (`id_utilisateur`),
  KEY `idx_code` (`code`),
  KEY `idx_email` (`email`),
  KEY `idx_expires` (`expires_at`),
  CONSTRAINT `passwordreset_ibfk_1` FOREIGN KEY (`id_utilisateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `PhotoChantier` (
  `id_photo` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `id_journal` int DEFAULT NULL,
  `type_photo` enum('avant','pendant','apres','probleme','general') DEFAULT 'general',
  `url` varchar(500) NOT NULL,
  `legende` text,
  `latitude` decimal(10,8) DEFAULT NULL,
  `longitude` decimal(11,8) DEFAULT NULL,
  `prise_par` int DEFAULT NULL,
  `validee_par` int DEFAULT NULL,
  `validee_le` datetime DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_photo`),
  KEY `id_journal` (`id_journal`),
  KEY `prise_par` (`prise_par`),
  KEY `idx_photo_chantier` (`id_chantier`),
  KEY `fk_photo_validee_par` (`validee_par`),
  CONSTRAINT `fk_photochantier_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  CONSTRAINT `fk_photochantier_id_journal` FOREIGN KEY (`id_journal`) REFERENCES `JournalChantier` (`id_journal`) ON DELETE SET NULL,
  CONSTRAINT `fk_photochantier_prise_par` FOREIGN KEY (`prise_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  CONSTRAINT `fk_photo_validee_par` FOREIGN KEY (`validee_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Plan` (
  `id_plan` int NOT NULL AUTO_INCREMENT,
  `nom` varchar(50) NOT NULL,
  `slug` varchar(50) NOT NULL,
  `prix_mensuel` decimal(10,2) NOT NULL,
  `prix_annuel` decimal(10,2) NOT NULL,
  `devise` varchar(3) DEFAULT 'EUR',
  `max_utilisateurs` int NOT NULL,
  `max_chantiers` int NOT NULL,
  `stockage_go` int NOT NULL,
  `fonctionnalites` json NOT NULL,
  `actif` tinyint(1) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_plan`),
  UNIQUE KEY `slug` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Pointage` (
  `id_pointage` int NOT NULL AUTO_INCREMENT,
  `id_ouvrier` int NOT NULL,
  `id_chantier` int NOT NULL,
  `date_pointage` date NOT NULL,
  `heure_arrivee` time DEFAULT NULL,
  `heure_depart` time DEFAULT NULL,
  `heures_travaillees` decimal(4,2) DEFAULT '0.00',
  `statut` enum('present','absent','retard','conge') DEFAULT 'present',
  `note` text,
  `pointe_par` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_pointage`),
  UNIQUE KEY `unique_pointage` (`id_ouvrier`,`id_chantier`,`date_pointage`),
  KEY `pointe_par` (`pointe_par`),
  KEY `idx_pointage_chantier` (`id_chantier`),
  KEY `idx_pointage_date` (`date_pointage`),
  CONSTRAINT `fk_pointage_id_ouvrier` FOREIGN KEY (`id_ouvrier`) REFERENCES `Ouvrier` (`id_ouvrier`) ON DELETE RESTRICT,
  CONSTRAINT `fk_pointage_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  CONSTRAINT `fk_pointage_pointe_par` FOREIGN KEY (`pointe_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `PointageHistorique` (
  `id_historique` int NOT NULL AUTO_INCREMENT,
  `id_pointage` int NOT NULL,
  `heure_arrivee` time DEFAULT NULL,
  `heure_depart` time DEFAULT NULL,
  `statut` varchar(20) DEFAULT NULL,
  `note` text,
  `pointe_par` int DEFAULT NULL,
  `modifie_par` int DEFAULT NULL,
  `modifie_le` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_historique`),
  KEY `idx_historique_pointage` (`id_pointage`),
  KEY `pointe_par` (`pointe_par`),
  KEY `modifie_par` (`modifie_par`),
  CONSTRAINT `pointagehistorique_ibfk_1` FOREIGN KEY (`id_pointage`) REFERENCES `Pointage` (`id_pointage`) ON DELETE CASCADE,
  CONSTRAINT `pointagehistorique_ibfk_2` FOREIGN KEY (`pointe_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  CONSTRAINT `pointagehistorique_ibfk_3` FOREIGN KEY (`modifie_par`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Rapport` (
  `id_rapport` int NOT NULL AUTO_INCREMENT,
  `numero_affaire` varchar(100) DEFAULT NULL,
  `numero_rapport` varchar(100) DEFAULT NULL,
  `nom_chantier` varchar(255) DEFAULT NULL,
  `adresse_chantier` varchar(500) DEFAULT NULL,
  `date_visite` date DEFAULT NULL,
  `phase` varchar(100) DEFAULT NULL,
  `equipe_presente` json DEFAULT NULL,
  `materiel_utilise` json DEFAULT NULL,
  `objectifs_limites` text,
  `deroulement` text,
  `investigation` json DEFAULT NULL,
  `autres_points` json DEFAULT NULL,
  `conclusion` text,
  `formulaire` json DEFAULT NULL,
  `photo_couverture` longtext,
  `statut` varchar(20) DEFAULT 'en_attente',
  `titre` varchar(255) DEFAULT NULL,
  `description` text,
  `fichier_pdf` longtext,
  `image_couverture` longtext,
  `image_couverture_type` varchar(50) DEFAULT NULL,
  `id_utilisateur` int NOT NULL,
  `id_entreprise` int DEFAULT NULL,
  `id_chantier` int DEFAULT NULL,
  `commentaire_admin` text,
  `id_validateur` int DEFAULT NULL,
  `date_validation` timestamp NULL DEFAULT NULL,
  `date_creation` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `date_modification` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_rapport`),
  KEY `id_validateur` (`id_validateur`),
  KEY `idx_rapport_chantier` (`id_chantier`),
  KEY `idx_rapport_utilisateur` (`id_utilisateur`),
  CONSTRAINT `rapport_ibfk_1` FOREIGN KEY (`id_utilisateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  CONSTRAINT `rapport_ibfk_2` FOREIGN KEY (`id_validateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  CONSTRAINT `rapport_ibfk_3` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  CONSTRAINT `fk_rapport_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `RapportChantier` (
  `id_rapport_chantier` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `id_auteur` int DEFAULT NULL,
  `date_debut` date NOT NULL,
  `date_fin` date NOT NULL,
  `sections` json NOT NULL,
  `contenu` json NOT NULL,
  `statut` enum('en_attente','valide','rejete') NOT NULL DEFAULT 'en_attente',
  `commentaire` text,
  `id_validateur` int DEFAULT NULL,
  `date_decision` datetime DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_rapport_chantier`),
  KEY `idx_rapportchantier_chantier` (`id_chantier`,`created_at`),
  KEY `id_auteur` (`id_auteur`),
  KEY `id_validateur` (`id_validateur`),
  CONSTRAINT `rapportchantier_ibfk_1` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  CONSTRAINT `rapportchantier_ibfk_2` FOREIGN KEY (`id_auteur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT,
  CONSTRAINT `rapportchantier_ibfk_3` FOREIGN KEY (`id_validateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Role` (
  `id_role` int NOT NULL AUTO_INCREMENT,
  `nom` varchar(50) NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `nom_role` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id_role`),
  UNIQUE KEY `nom` (`nom`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `RoleEntreprise` (
  `id_role_entreprise` int NOT NULL AUTO_INCREMENT,
  `nom` varchar(100) NOT NULL,
  `description` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_role_entreprise`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `RoleEntrepriseRef` (
  `id_role_entreprise` int NOT NULL AUTO_INCREMENT,
  `nom` varchar(50) NOT NULL,
  `description` varchar(255) DEFAULT NULL,
  `permissions` json NOT NULL,
  PRIMARY KEY (`id_role_entreprise`),
  UNIQUE KEY `nom` (`nom`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `StockSecurite` (
  `id_stock` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `nom_article` varchar(255) NOT NULL,
  `categorie` enum('epi','extincteur','signalisation','premier_secours','protection_collective','autre') NOT NULL DEFAULT 'autre',
  `quantite` int NOT NULL DEFAULT '0',
  `quantite_min` int DEFAULT '0',
  `unite` varchar(50) DEFAULT 'unité',
  `emplacement` varchar(255) DEFAULT NULL,
  `etat` enum('neuf','bon','usage','a_remplacer','hors_service') DEFAULT 'bon',
  `date_peremption` date DEFAULT NULL,
  `date_derniere_verification` date DEFAULT NULL,
  `date_prochaine_verification` date DEFAULT NULL,
  `frequence_verification_jours` int DEFAULT '90',
  `responsable` int DEFAULT NULL,
  `notes` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_stock`),
  KEY `responsable` (`responsable`),
  KEY `idx_stock_chantier` (`id_chantier`),
  KEY `idx_stock_categorie` (`categorie`),
  CONSTRAINT `fk_stocksecurite_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE RESTRICT,
  CONSTRAINT `fk_stocksecurite_responsable` FOREIGN KEY (`responsable`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Tache` (
  `id_tache` int NOT NULL AUTO_INCREMENT,
  `id_chantier` int NOT NULL,
  `id_lot` int DEFAULT NULL,
  `parent_id` int DEFAULT NULL,
  `nom` varchar(255) NOT NULL,
  `description` text,
  `pourcentage` decimal(5,2) DEFAULT '0.00',
  `date_debut` date DEFAULT NULL,
  `date_fin_prevue` date DEFAULT NULL,
  `date_fin_reelle` date DEFAULT NULL,
  `duree_jours` int DEFAULT '1',
  `statut` enum('a_faire','en_cours','en_attente','termine') DEFAULT 'a_faire',
  `priorite` enum('basse','normale','haute','urgente') DEFAULT 'normale',
  `assignee_a` int DEFAULT NULL,
  `est_critique` tinyint(1) DEFAULT '0',
  `marge_jours` int DEFAULT '0',
  `couleur` varchar(7) DEFAULT '#3B82F6',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_tache`),
  KEY `id_lot` (`id_lot`),
  KEY `assignee_a` (`assignee_a`),
  KEY `idx_tache_chantier` (`id_chantier`),
  CONSTRAINT `fk_tache_id_chantier` FOREIGN KEY (`id_chantier`) REFERENCES `Chantier` (`id_chantier`) ON DELETE CASCADE,
  CONSTRAINT `fk_tache_id_lot` FOREIGN KEY (`id_lot`) REFERENCES `Lot` (`id_lot`) ON DELETE SET NULL,
  CONSTRAINT `fk_tache_parent_id` FOREIGN KEY (`parent_id`) REFERENCES `Tache` (`id_tache`) ON DELETE SET NULL,
  CONSTRAINT `fk_tache_assignee_a` FOREIGN KEY (`assignee_a`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Utilisateur` (
  `id_utilisateur` int NOT NULL AUTO_INCREMENT,
  `id_entreprise` int DEFAULT NULL,
  `id_role` int DEFAULT '2',
  `id_role_entreprise` int DEFAULT '4',
  `nom` varchar(100) NOT NULL,
  `prenom` varchar(100) DEFAULT NULL,
  `email` varchar(191) NOT NULL,
  `mot_de_passe` varchar(255) DEFAULT NULL,
  `provider` varchar(50) DEFAULT 'local',
  `provider_id` varchar(255) DEFAULT NULL,
  `photo_url` varchar(500) DEFAULT NULL,
  `telephone` varchar(20) DEFAULT NULL,
  `statut` enum('actif','bloque','inactif') DEFAULT 'actif',
  `email_verifie` tinyint(1) DEFAULT '0',
  `otp_code` varchar(10) DEFAULT NULL,
  `otp_expires_at` datetime DEFAULT NULL,
  `derniere_connexion` datetime DEFAULT NULL,
  `date_creation` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `nb_rapports_inspection` int NOT NULL DEFAULT '0',
  `abonnement_particulier` enum('gratuit','pro') NOT NULL DEFAULT 'gratuit',
  `abonnement_particulier_expire_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id_utilisateur`),
  UNIQUE KEY `email` (`email`),
  KEY `id_role` (`id_role`),
  KEY `idx_user_entreprise` (`id_entreprise`),
  KEY `idx_user_email` (`email`),
  CONSTRAINT `fk_utilisateur_id_entreprise` FOREIGN KEY (`id_entreprise`) REFERENCES `Entreprise` (`id_entreprise`) ON DELETE RESTRICT,
  CONSTRAINT `fk_utilisateur_id_role` FOREIGN KEY (`id_role`) REFERENCES `Role` (`id_role`) ON DELETE RESTRICT,
  CONSTRAINT `fk_utilisateur_id_role_entreprise` FOREIGN KEY (`id_role_entreprise`) REFERENCES `RoleEntreprise` (`id_role_entreprise`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `VerificationPeriodique` (
  `id_verification` int NOT NULL AUTO_INCREMENT,
  `id_stock` int NOT NULL,
  `date_verification` date NOT NULL,
  `resultat` enum('conforme','non_conforme','a_surveiller') NOT NULL,
  `verificateur` int NOT NULL,
  `observations` text,
  `actions_correctives` text,
  `prochaine_verification` date DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_verification`),
  KEY `verificateur` (`verificateur`),
  KEY `idx_verif_stock` (`id_stock`),
  CONSTRAINT `fk_verificationperiodique_id_stock` FOREIGN KEY (`id_stock`) REFERENCES `StockSecurite` (`id_stock`) ON DELETE CASCADE,
  CONSTRAINT `fk_verificationperiodique_verificateur` FOREIGN KEY (`verificateur`) REFERENCES `Utilisateur` (`id_utilisateur`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- ------------------------------------------------------------
-- Données de référence
-- ------------------------------------------------------------
INSERT INTO `Role` (`id_role`, `nom`, `nom_role`) VALUES
  (1, 'Administrateur', 'Administrateur'),
  (2, 'Utilisateur', 'Utilisateur');

INSERT INTO `RoleEntreprise` (`id_role_entreprise`, `nom`, `description`) VALUES
  (1, 'Admin', 'Administrateur de l''entreprise'),
  (2, 'Chef chantier', 'Chef de chantier'),
  (3, 'Conducteur', 'Conducteur de travaux'),
  (4, 'Ouvrier', 'Ouvrier');

INSERT INTO `RoleEntrepriseRef` (`id_role_entreprise`, `nom`, `description`, `permissions`) VALUES
  (1, 'admin', 'Administrateur — accès complet', '["tout"]'),
  (2, 'chef_chantier', 'Chef de chantier — gère ses chantiers', '["chantiers_assignes", "journal", "photos", "taches", "pointage", "chat", "documents", "equipe"]'),
  (3, 'conducteur_travaux', 'Conducteur de travaux — vue globale lecture', '["chantiers_lecture", "rapports", "budget_lecture", "documents_lecture"]'),
  (4, 'ouvrier', 'Ouvrier — accès minimal', '["pointage", "chat"]');

INSERT INTO `Plan` (`id_plan`, `nom`, `slug`, `prix_mensuel`, `prix_annuel`, `devise`, `max_utilisateurs`, `max_chantiers`, `stockage_go`, `fonctionnalites`, `actif`) VALUES
  (1, 'Essentiel', 'essentiel', 29.00, 290.00, 'EUR', 1, 5, 2, '["chantiers", "journal", "photos", "taches", "rapports", "documents"]', 1),
  (2, 'Pro', 'pro', 79.00, 790.00, 'EUR', 5, 15, 10, '["chantiers", "journal", "photos", "taches", "rapports", "documents", "equipes", "pointage", "materiel", "budget", "chat", "invitations"]', 1),
  (3, 'Enterprise', 'enterprise', 0.00, 0.00, 'EUR', 999, 999, 100, '["chantiers", "journal", "photos", "taches", "rapports", "documents", "equipes", "pointage", "materiel", "budget", "chat", "invitations", "gantt", "hse", "api", "support_prioritaire"]', 1);
