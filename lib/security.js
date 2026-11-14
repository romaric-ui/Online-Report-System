// Module de validation et sécurité pour l'API
import crypto from 'crypto';
import validator from 'validator';
import { SECURITY_CONFIG, SECURITY_MESSAGES } from './security-config.js';
import { connectDB } from './database.js';
import { journaliser } from './journal-securite.js';

/**
 * Valide et nettoie les données d'entrée pour éviter les injections
 */

// Validation de l'email
export function validateEmail(email) {
  if (!email || typeof email !== 'string') {
    return { isValid: false, error: 'Email requis' };
  }
  
  const cleanEmail = email.trim().toLowerCase();
  
  if (!validator.isEmail(cleanEmail)) {
    return { isValid: false, error: 'Format d\'email invalide' };
  }
  
  if (cleanEmail.length > 150) {
    return { isValid: false, error: 'Email trop long (max 150 caractères)' };
  }
  
  return { isValid: true, value: cleanEmail };
}

// Validation du mot de passe
export function validatePassword(password) {
  if (!password || typeof password !== 'string') {
    return { isValid: false, error: 'Mot de passe requis' };
  }

  if (password.length < SECURITY_CONFIG.password.minLength) {
    return { isValid: false, error: `Le mot de passe doit contenir au moins ${SECURITY_CONFIG.password.minLength} caractères` };
  }

  if (password.length > SECURITY_CONFIG.password.maxLength) {
    return { isValid: false, error: `Mot de passe trop long (max ${SECURITY_CONFIG.password.maxLength} caractères)` };
  }

  if (SECURITY_CONFIG.password.requireUppercase && !/[A-Z]/.test(password)) {
    return { isValid: false, error: SECURITY_MESSAGES.passwordTooWeak };
  }

  if (SECURITY_CONFIG.password.requireLowercase && !/[a-z]/.test(password)) {
    return { isValid: false, error: SECURITY_MESSAGES.passwordTooWeak };
  }

  if (SECURITY_CONFIG.password.requireNumbers && !/\d/.test(password)) {
    return { isValid: false, error: SECURITY_MESSAGES.passwordTooWeak };
  }

  for (const pattern of SECURITY_CONFIG.password.commonPatterns) {
    if (pattern.test(password)) {
      return { isValid: false, error: SECURITY_MESSAGES.passwordTooWeak };
    }
  }

  return { isValid: true, value: password };
}

// Validation des noms (prénom, nom)
export function validateName(name, fieldName = 'nom') {
  if (!name || typeof name !== 'string') {
    return { isValid: false, error: `${fieldName} requis` };
  }
  
  const cleanName = name.trim();
  
  if (cleanName.length < 2) {
    return { isValid: false, error: `${fieldName} trop court (min 2 caractères)` };
  }
  
  if (cleanName.length > 100) {
    return { isValid: false, error: `${fieldName} trop long (max 100 caractères)` };
  }
  
  // Autoriser seulement lettres, espaces, tirets et apostrophes
  if (!/^[a-zA-ZÀ-ÿ\s\-']+$/.test(cleanName)) {
    return { isValid: false, error: `${fieldName} contient des caractères invalides` };
  }
  
  return { isValid: true, value: cleanName };
}

// Validation des IDs numériques
export function validateId(id, fieldName = 'ID') {
  if (!id) {
    return { isValid: false, error: `${fieldName} requis` };
  }
  
  // Chiffres uniquement : parseInt lirait « 12abc » comme 12 et agirait sur un autre élément
  const texte = String(id).trim();
  const numericId = /^\d+$/.test(texte) ? Number(texte) : NaN;

  if (!Number.isSafeInteger(numericId) || numericId <= 0) {
    return { isValid: false, error: `${fieldName} invalide` };
  }
  
  return { isValid: true, value: numericId };
}

// Validation des données de rapport
export function validateReportData(data) {
  const errors = [];
  
  // Validation des champs texte
  const textFields = ['entreprise', 'proprietaire', 'maitreOuvrage', 'centreTravaux'];
  textFields.forEach(field => {
    if (data[field] && typeof data[field] === 'string') {
      if (data[field].length > 255) {
        errors.push(`${field} trop long (max 255 caractères)`);
      }
      // Nettoyer les caractères dangereux
      data[field] = data[field].trim().replace(/[<>'"]/g, '');
    }
  });
  
  // Validation des numéros
  if (data.phase && (isNaN(data.phase) || data.phase < 1 || data.phase > 10)) {
    errors.push('Phase invalide (doit être entre 1 et 10)');
  }
  
  // Validation des dates
  if (data.dateIntervention && !validator.isISO8601(data.dateIntervention)) {
    errors.push('Date d\'intervention invalide');
  }
  
  return {
    isValid: errors.length === 0,
    errors: errors,
    cleanData: data
  };
}

// Protection contre le brute force - Limitation de taux, par clé
// (ex. « login:email », « code-send-ip:1.2.3.4 »).
// Compteurs en base (table LimiteTentative, migration 017) : partagés par toutes les
// instances et conservés après un redémarrage. La clé n'y est stockée qu'en HMAC.
function hacherCle(key) {
  // En production, jamais de clé de secours : elle serait la même pour tout le monde
  // (elle est dans le code) et NextAuth exige de toute façon ce secret.
  const secret = process.env.NEXTAUTH_SECRET
    || (process.env.NODE_ENV !== 'production' ? 'limite-tentatives' : null);
  if (!secret) throw new Error('NEXTAUTH_SECRET requis en production');
  return crypto.createHmac('sha256', secret).update(String(key)).digest('hex');
}

export async function rateLimitCheck(key, maxAttempts = SECURITY_CONFIG.rateLimits.login.maxAttempts, windowMs = SECURITY_CONFIG.rateLimits.login.windowMs) {
  const cle = hacherCle(key);
  const fenetreMicro = Math.round(windowMs * 1000);

  try {
    const db = await connectDB();

    // Une seule ligne par clé : la première tentative ouvre la fenêtre, une fenêtre
    // expirée repart à 1. `compteur` est mis à jour avant `fin_fenetre` (MySQL
    // évalue les affectations dans l'ordre), il lit donc encore l'ancienne fin.
    await db.query(
      `INSERT INTO LimiteTentative (cle_hash, compteur, fin_fenetre)
       VALUES (?, 1, DATE_ADD(NOW(3), INTERVAL ? MICROSECOND))
       ON DUPLICATE KEY UPDATE
         compteur = IF(fin_fenetre <= NOW(3), 1, compteur + 1),
         fin_fenetre = IF(fin_fenetre <= NOW(3), DATE_ADD(NOW(3), INTERVAL ? MICROSECOND), fin_fenetre)`,
      [cle, fenetreMicro, fenetreMicro]
    );
    const [rows] = await db.query(
      'SELECT compteur, UNIX_TIMESTAMP(fin_fenetre) * 1000 AS fin FROM LimiteTentative WHERE cle_hash = ?',
      [cle]
    );

    // Purge occasionnelle des compteurs expirés pour borner la table
    if (Math.random() < 0.02) {
      db.query('DELETE FROM LimiteTentative WHERE fin_fenetre < NOW(3)').catch(() => {});
    }

    const count = Number(rows[0]?.compteur ?? maxAttempts + 1);
    // Premier refus de la fenêtre seulement (une rafale ne remplit pas le journal).
    // Seul le préfixe est journalisé : la clé peut contenir un email.
    if (count === maxAttempts + 1) {
      const [prefixe, ...reste] = String(key).split(':');
      await journaliser('limite_atteinte', {
        ip: prefixe.endsWith('-ip') ? reste.join(':') : null,
        detail: prefixe,
      });
    }
    return {
      allowed: count <= maxAttempts,
      remainingAttempts: Math.max(0, maxAttempts - count),
      resetTime: Math.round(Number(rows[0]?.fin ?? Date.now() + windowMs))
    };
  } catch (error) {
    // Base indisponible : on refuse plutôt que de laisser passer sans limite
    console.error('Limite de tentatives indisponible:', error.message);
    return { allowed: false, remainingAttempts: 0, resetTime: Date.now() + windowMs };
  }
}

export async function rateLimitReset(key) {
  try {
    const db = await connectDB();
    await db.query('DELETE FROM LimiteTentative WHERE cle_hash = ?', [hacherCle(key)]);
  } catch (error) {
    console.error('Remise à zéro de la limite impossible:', error.message);
  }
}

// Nombre de proxys devant l'app (PROXYS_DE_CONFIANCE, 1 par défaut : le proxy de Hostinger).
// À confirmer après déploiement avec l’événement « Connexion échouée » du journal de sécurité (IP et x-forwarded-for reçu).
export function proxysDeConfiance() {
  const n = Number.parseInt(process.env.PROXYS_DE_CONFIANCE ?? '', 10);
  return Number.isInteger(n) && n >= 0 ? n : 1;
}

// Adresse IP du client, pour les limites de tentatives.
// Chaque proxy ajoute À LA FIN de x-forwarded-for l'adresse qui l'a contacté ; le début de
// l'en-tête est écrit par le client et peut être faux. On lit donc l'élément ajouté par le
// premier proxy de confiance, en partant de la fin. x-real-ip est ignoré (on ne sait pas qui le pose).
// Sans proxy (0) ou sans en-tête : « unknown », compteur partagé, les limites par email restent.
// `headers` : objet Headers (route API) ou objet simple (req de NextAuth).
export function getClientIp(headers) {
  const get = (name) =>
    typeof headers?.get === 'function' ? headers.get(name) : headers?.[name];
  const n = proxysDeConfiance();
  const chaine = String(get('x-forwarded-for') || '').split(',').map((ip) => ip.trim()).filter(Boolean);
  if (!n || !chaine.length) return 'unknown';
  // Moins d'éléments que de proxys : tous viennent de proxys de confiance, on prend le plus lointain
  return chaine[Math.max(0, chaine.length - n)];
}

// Nettoyer les données pour éviter XSS
// Texte saisi inséré dans un email HTML : on échappe au lieu de supprimer, pour garder le message intact
export function echapperHtml(texte) {
  return String(texte ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeInput(input) {
  if (typeof input !== 'string') return input;
  
  return input
    .trim()
    .replace(/[<>'"&]/g, '') // Supprimer les caractères HTML dangereux
    .substring(0, 1000); // Limiter la longueur
}

// Validation générale des données JSON
export function validateRequestBody(body, requiredFields = []) {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: 'Données invalides' };
  }
  
  const missingFields = requiredFields.filter(field => !body[field]);
  if (missingFields.length > 0) {
    return { 
      isValid: false, 
      error: `Champs manquants: ${missingFields.join(', ')}` 
    };
  }
  
  return { isValid: true };
}