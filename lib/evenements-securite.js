// Types d'événements du journal de sécurité (lib/journal-securite.js), lus aussi par la page
// /admin/journal : module sans dépendance serveur.
// Niveau « alerte » : tentative possible, compte pour les alertes par email ; « info » : action légitime tracée.
export const EVENEMENTS = {
  connexion_reussie:         { niveau: 'info',   libelle: 'Connexion réussie' },
  connexion_echouee:         { niveau: 'alerte', libelle: 'Connexion échouée' },
  connexion_compte_bloque:   { niveau: 'alerte', libelle: 'Connexion d’un compte bloqué' },
  limite_atteinte:           { niveau: 'alerte', libelle: 'Limite de tentatives atteinte' },
  acces_refuse:              { niveau: 'alerte', libelle: 'Accès refusé' },
  mot_de_passe_modifie:      { niveau: 'info',   libelle: 'Mot de passe modifié' },
  mot_de_passe_reinitialise: { niveau: 'info',   libelle: 'Mot de passe réinitialisé' },
  compte_google_lie:         { niveau: 'info',   libelle: 'Compte lié à Google' },
  compte_bloque:             { niveau: 'info',   libelle: 'Compte bloqué' },
  compte_debloque:           { niveau: 'info',   libelle: 'Compte débloqué' },
  compte_supprime:           { niveau: 'info',   libelle: 'Compte supprimé' },
  compte_modifie_admin:      { niveau: 'info',   libelle: 'Compte modifié par l’administration' },
  compte_cree_admin:         { niveau: 'info',   libelle: 'Compte créé par l’administration' },
  invitation_envoyee:        { niveau: 'info',   libelle: 'Invitation envoyée' },
  invitation_acceptee:       { niveau: 'info',   libelle: 'Invitation acceptée' },
  invitation_annulee:        { niveau: 'info',   libelle: 'Invitation annulée' },
  invitation_renvoyee:       { niveau: 'info',   libelle: 'Invitation renvoyée par email' },
  role_membre_modifie:       { niveau: 'info',   libelle: 'Rôle d’un membre modifié' },
  membre_retire:             { niveau: 'info',   libelle: 'Membre retiré de l’entreprise' },
  chef_affecte:              { niveau: 'info',   libelle: 'Chef ou ouvrier affecté à un chantier' },
  chef_retire:               { niveau: 'info',   libelle: 'Chef ou ouvrier retiré d’un chantier' },
  photo_supprimee:           { niveau: 'info',   libelle: 'Photo de chantier supprimée' },
  chantier_annule:           { niveau: 'info',   libelle: 'Chantier annulé' },
  chantier_rouvert:          { niveau: 'info',   libelle: 'Chantier rouvert' },
  alerte_envoyee:            { niveau: 'info',   libelle: 'Alerte envoyée à l’administration' },
};

export const TYPES_ALERTE = Object.keys(EVENEMENTS).filter((t) => EVENEMENTS[t].niveau === 'alerte');

// Alerte par email : SEUIL événements « alerte » de la même IP (ou du même compte, sans IP) en
// FENETRE_MINUTES, puis plus d'email pour cette IP ou ce compte pendant SILENCE_MINUTES
export const ALERTE = { seuil: 10, fenetreMinutes: 15, silenceMinutes: 60 };
