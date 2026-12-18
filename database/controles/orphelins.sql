-- Lignes orphelines : lignes qui désignent un parent qui n'existe plus (chantier, compte, ouvrier…).
-- Lecture seule. À lancer AVANT la migration 026 (base locale) pour voir ce qu'elle nettoiera :
-- « supprimée » = la ligne sera effacée, « mise à NULL » = le lien sera vidé, la ligne gardée.
-- Après la migration, les clés étrangères empêchent tout nouvel orphelin : toutes les lignes à 0.

SELECT 'Abonnement.id_entreprise' AS colonne, 'Entreprise' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `Abonnement` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL
UNION ALL
SELECT 'Abonnement.id_plan' AS colonne, 'Plan' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `Abonnement` c LEFT JOIN `Plan` p ON p.`id_plan` = c.`id_plan` WHERE c.`id_plan` IS NOT NULL AND p.`id_plan` IS NULL
UNION ALL
SELECT 'Materiel.id_entreprise' AS colonne, 'Entreprise' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `Materiel` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL
UNION ALL
SELECT 'Ouvrier.id_entreprise' AS colonne, 'Entreprise' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `Ouvrier` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL
UNION ALL
SELECT 'Utilisateur.id_entreprise' AS colonne, 'Entreprise' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `Utilisateur` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL
UNION ALL
SELECT 'Utilisateur.id_role' AS colonne, 'Role' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `Utilisateur` c LEFT JOIN `Role` p ON p.`id_role` = c.`id_role` WHERE c.`id_role` IS NOT NULL AND p.`id_role` IS NULL
UNION ALL
SELECT 'Utilisateur.id_role_entreprise' AS colonne, 'RoleEntreprise' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `Utilisateur` c LEFT JOIN `RoleEntreprise` p ON p.`id_role_entreprise` = c.`id_role_entreprise` WHERE c.`id_role_entreprise` IS NOT NULL AND p.`id_role_entreprise` IS NULL
UNION ALL
SELECT 'Chantier.id_entreprise' AS colonne, 'Entreprise' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `Chantier` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL
UNION ALL
SELECT 'Chantier.created_by' AS colonne, 'Utilisateur' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `Chantier` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`created_by` WHERE c.`created_by` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'InvitationEntreprise.id_entreprise' AS colonne, 'Entreprise' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `InvitationEntreprise` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL
UNION ALL
SELECT 'InvitationEntreprise.role_attribue' AS colonne, 'RoleEntreprise' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `InvitationEntreprise` c LEFT JOIN `RoleEntreprise` p ON p.`id_role_entreprise` = c.`role_attribue` WHERE c.`role_attribue` IS NOT NULL AND p.`id_role_entreprise` IS NULL
UNION ALL
SELECT 'InvitationEntreprise.invite_par' AS colonne, 'Utilisateur' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `InvitationEntreprise` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`invite_par` WHERE c.`invite_par` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'Message.id_utilisateur' AS colonne, 'Utilisateur' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `Message` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`id_utilisateur` WHERE c.`id_utilisateur` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'Message.repondu_par' AS colonne, 'Utilisateur' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `Message` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`repondu_par` WHERE c.`repondu_par` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'Notification.id_utilisateur' AS colonne, 'Utilisateur' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `Notification` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`id_utilisateur` WHERE c.`id_utilisateur` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'otp_verification.user_id' AS colonne, 'Utilisateur' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `otp_verification` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`user_id` WHERE c.`user_id` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'AffectationChantier.id_ouvrier' AS colonne, 'Ouvrier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `AffectationChantier` c LEFT JOIN `Ouvrier` p ON p.`id_ouvrier` = c.`id_ouvrier` WHERE c.`id_ouvrier` IS NOT NULL AND p.`id_ouvrier` IS NULL
UNION ALL
SELECT 'AffectationChantier.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `AffectationChantier` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'AffectationMateriel.id_materiel' AS colonne, 'Materiel' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `AffectationMateriel` c LEFT JOIN `Materiel` p ON p.`id_materiel` = c.`id_materiel` WHERE c.`id_materiel` IS NOT NULL AND p.`id_materiel` IS NULL
UNION ALL
SELECT 'AffectationMateriel.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `AffectationMateriel` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'AffectationMateriel.sorti_par' AS colonne, 'Utilisateur' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `AffectationMateriel` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`sorti_par` WHERE c.`sorti_par` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'BudgetChantier.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `BudgetChantier` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'ChecklistSecurite.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `ChecklistSecurite` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'ChecklistSecurite.remplie_par' AS colonne, 'Utilisateur' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `ChecklistSecurite` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`remplie_par` WHERE c.`remplie_par` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'Conversation.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `Conversation` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'Depense.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `Depense` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'Depense.cree_par' AS colonne, 'Utilisateur' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `Depense` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`cree_par` WHERE c.`cree_par` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'Depense.valide_par' AS colonne, 'Utilisateur' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `Depense` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`valide_par` WHERE c.`valide_par` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'DocumentChantier.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `DocumentChantier` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'DocumentChantier.uploaded_by' AS colonne, 'Utilisateur' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `DocumentChantier` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`uploaded_by` WHERE c.`uploaded_by` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'IncidentSecurite.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `IncidentSecurite` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'IncidentSecurite.declare_par' AS colonne, 'Utilisateur' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `IncidentSecurite` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`declare_par` WHERE c.`declare_par` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'Jalon.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `Jalon` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'JournalChantier.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `JournalChantier` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'JournalChantier.redige_par' AS colonne, 'Utilisateur' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `JournalChantier` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`redige_par` WHERE c.`redige_par` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'Lot.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `Lot` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'Pointage.id_ouvrier' AS colonne, 'Ouvrier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `Pointage` c LEFT JOIN `Ouvrier` p ON p.`id_ouvrier` = c.`id_ouvrier` WHERE c.`id_ouvrier` IS NOT NULL AND p.`id_ouvrier` IS NULL
UNION ALL
SELECT 'Pointage.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `Pointage` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'Pointage.pointe_par' AS colonne, 'Utilisateur' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `Pointage` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`pointe_par` WHERE c.`pointe_par` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'Rapport.id_entreprise' AS colonne, 'Entreprise' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `Rapport` c LEFT JOIN `Entreprise` p ON p.`id_entreprise` = c.`id_entreprise` WHERE c.`id_entreprise` IS NOT NULL AND p.`id_entreprise` IS NULL
UNION ALL
SELECT 'StockSecurite.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `StockSecurite` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'StockSecurite.responsable' AS colonne, 'Utilisateur' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `StockSecurite` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`responsable` WHERE c.`responsable` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'ChatMessage.id_conversation' AS colonne, 'Conversation' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `ChatMessage` c LEFT JOIN `Conversation` p ON p.`id_conversation` = c.`id_conversation` WHERE c.`id_conversation` IS NOT NULL AND p.`id_conversation` IS NULL
UNION ALL
SELECT 'ChatMessage.id_utilisateur' AS colonne, 'Utilisateur' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `ChatMessage` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`id_utilisateur` WHERE c.`id_utilisateur` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'DonneesFormulaire.id_rapport' AS colonne, 'Rapport' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `DonneesFormulaire` c LEFT JOIN `Rapport` p ON p.`id_rapport` = c.`id_rapport` WHERE c.`id_rapport` IS NOT NULL AND p.`id_rapport` IS NULL
UNION ALL
SELECT 'HistoriqueTelechargement.id_rapport' AS colonne, 'Rapport' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `HistoriqueTelechargement` c LEFT JOIN `Rapport` p ON p.`id_rapport` = c.`id_rapport` WHERE c.`id_rapport` IS NOT NULL AND p.`id_rapport` IS NULL
UNION ALL
SELECT 'HistoriqueTelechargement.id_utilisateur' AS colonne, 'Utilisateur' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `HistoriqueTelechargement` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`id_utilisateur` WHERE c.`id_utilisateur` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'ImageCouverture.id_rapport' AS colonne, 'Rapport' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `ImageCouverture` c LEFT JOIN `Rapport` p ON p.`id_rapport` = c.`id_rapport` WHERE c.`id_rapport` IS NOT NULL AND p.`id_rapport` IS NULL
UNION ALL
SELECT 'ItemChecklist.id_checklist' AS colonne, 'ChecklistSecurite' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `ItemChecklist` c LEFT JOIN `ChecklistSecurite` p ON p.`id_checklist` = c.`id_checklist` WHERE c.`id_checklist` IS NOT NULL AND p.`id_checklist` IS NULL
UNION ALL
SELECT 'MouvementStock.id_stock' AS colonne, 'StockSecurite' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `MouvementStock` c LEFT JOIN `StockSecurite` p ON p.`id_stock` = c.`id_stock` WHERE c.`id_stock` IS NOT NULL AND p.`id_stock` IS NULL
UNION ALL
SELECT 'MouvementStock.effectue_par' AS colonne, 'Utilisateur' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `MouvementStock` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`effectue_par` WHERE c.`effectue_par` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'PhotoChantier.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `PhotoChantier` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'PhotoChantier.id_journal' AS colonne, 'JournalChantier' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `PhotoChantier` c LEFT JOIN `JournalChantier` p ON p.`id_journal` = c.`id_journal` WHERE c.`id_journal` IS NOT NULL AND p.`id_journal` IS NULL
UNION ALL
SELECT 'PhotoChantier.prise_par' AS colonne, 'Utilisateur' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `PhotoChantier` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`prise_par` WHERE c.`prise_par` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'Tache.id_chantier' AS colonne, 'Chantier' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `Tache` c LEFT JOIN `Chantier` p ON p.`id_chantier` = c.`id_chantier` WHERE c.`id_chantier` IS NOT NULL AND p.`id_chantier` IS NULL
UNION ALL
SELECT 'Tache.id_lot' AS colonne, 'Lot' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `Tache` c LEFT JOIN `Lot` p ON p.`id_lot` = c.`id_lot` WHERE c.`id_lot` IS NOT NULL AND p.`id_lot` IS NULL
UNION ALL
SELECT 'Tache.parent_id' AS colonne, 'Tache' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `Tache` c LEFT JOIN `Tache` p ON p.`id_tache` = c.`parent_id` WHERE c.`parent_id` IS NOT NULL AND p.`id_tache` IS NULL
UNION ALL
SELECT 'Tache.assignee_a' AS colonne, 'Utilisateur' AS vise, 'mise à NULL' AS traitement, COUNT(*) AS orphelins
  FROM `Tache` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`assignee_a` WHERE c.`assignee_a` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'VerificationPeriodique.id_stock' AS colonne, 'StockSecurite' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `VerificationPeriodique` c LEFT JOIN `StockSecurite` p ON p.`id_stock` = c.`id_stock` WHERE c.`id_stock` IS NOT NULL AND p.`id_stock` IS NULL
UNION ALL
SELECT 'VerificationPeriodique.verificateur' AS colonne, 'Utilisateur' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `VerificationPeriodique` c LEFT JOIN `Utilisateur` p ON p.`id_utilisateur` = c.`verificateur` WHERE c.`verificateur` IS NOT NULL AND p.`id_utilisateur` IS NULL
UNION ALL
SELECT 'DependanceTache.id_predecesseur' AS colonne, 'Tache' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `DependanceTache` c LEFT JOIN `Tache` p ON p.`id_tache` = c.`id_predecesseur` WHERE c.`id_predecesseur` IS NOT NULL AND p.`id_tache` IS NULL
UNION ALL
SELECT 'DependanceTache.id_successeur' AS colonne, 'Tache' AS vise, 'supprimée' AS traitement, COUNT(*) AS orphelins
  FROM `DependanceTache` c LEFT JOIN `Tache` p ON p.`id_tache` = c.`id_successeur` WHERE c.`id_successeur` IS NOT NULL AND p.`id_tache` IS NULL
ORDER BY orphelins DESC, colonne;
