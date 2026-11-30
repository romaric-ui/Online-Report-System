// Configuration de sécurité centralisée
export const SECURITY_CONFIG = {
  // Limites de tentatives (rateLimitCheck, lib/security.js)
  rateLimits: {
    // Connexion et inscription
    login: {
      maxAttempts: 5,          // par email
      maxAttemptsPerIp: 50,    // large : un bureau entier peut partager une IP
      windowMs: 15 * 60 * 1000, // 15 minutes
    },
    register: {
      maxAttempts: 3,
      windowMs: 10 * 60 * 1000, // 10 minutes
    },

    // Codes à 6 chiffres (vérification d'email, mot de passe oublié)
    codeSend: {
      maxAttempts: 3,          // envois par email
      maxAttemptsPerIp: 10,
      windowMs: 10 * 60 * 1000,
    },
    codeVerify: {
      maxAttemptsPerIp: 30,    // en plus de la limite de 5 essais par code
      windowMs: 10 * 60 * 1000,
    },

    // Renvoi de l'email d'une invitation par l'admin (chaque renvoi part par email)
    invitationResend: {
      maxAttempts: 3,              // par invitation
      maxAttemptsPerAccount: 20,   // par admin
      windowMs: 60 * 60 * 1000,    // 1 heure
    },
  },

  // Validation des mots de passe
  password: {
    minLength: 8,
    maxLength: 128,
    requireUppercase: true,
    requireLowercase: true,
    requireNumbers: true,
    commonPatterns: [
      /^password/i,
      /^123456/,
      /^qwerty/i,
      /^admin/i,
      /^guest/i
    ]
  },
};

// Messages d'erreur standardisés
export const SECURITY_MESSAGES = {
  invalidInput: 'Données d\'entrée invalides',
  rateLimitExceeded: 'Trop de tentatives. Veuillez patienter avant de réessayer.',
  invalidCredentials: 'Identifiants incorrects',
  accountLocked: 'Compte temporairement verrouillé suite à trop de tentatives de connexion',
  passwordTooWeak: 'Mot de passe trop faible. Il doit contenir au moins 8 caractères avec majuscules, minuscules et chiffres.',
  emailExists: 'Cette adresse email est déjà utilisée',
  userNotFound: 'Utilisateur non trouvé',
  unauthorizedAccess: 'Accès non autorisé',
  suspiciousActivity: 'Activité suspecte détectée',
  dataIntegrityError: 'Erreur d\'intégrité des données'
};
