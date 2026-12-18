// lib/database.js - Connexion MySQL : WAMP en développement, base Hostinger en production (variables DB_*)
import mysql from 'mysql2/promise';

const isProduction = process.env.NODE_ENV === 'production';

// Base sur la même machine que l'app (cas Hostinger : 127.0.0.1) : les données ne quittent pas
// le serveur, le chiffrement est inutile. Toute autre adresse passe par le réseau.
const HOTES_LOCAUX = ['localhost', '127.0.0.1', '::1'];
export const estHoteLocal = (hote) => HOTES_LOCAUX.includes(String(hote || '').trim().toLowerCase());

// Valeurs de WAMP, utilisées en développement quand une variable manque
const DEFAUTS_DEV = { DB_HOST: 'localhost', DB_USER: 'root', DB_PASSWORD: '', DB_NAME: 'onlinereports' };

const lire = (nom) => process.env[nom] ?? (isProduction ? undefined : DEFAUTS_DEV[nom]);

// Certificat de l'autorité du serveur MySQL (contenu PEM). Obligatoire en production pour une base
// distante : sans lui, la connexion resterait chiffrée mais un serveur usurpé ne serait pas détecté.
const caCert = process.env.DB_CA_CERT?.replace(/\\n/g, '\n');

const dbConfig = {
  host: lire('DB_HOST'),
  user: lire('DB_USER'),
  password: lire('DB_PASSWORD'),
  database: lire('DB_NAME'),
  port: parseInt(process.env.DB_PORT || '3306', 10),
  ssl: caCert ? { ca: caCert, rejectUnauthorized: true, minVersion: 'TLSv1.2' } : undefined,
  connectTimeout: 30000,
};

// Pool de connexions pour de meilleures performances
let connectionPool;

// Configuration optimisée du pool (sans options non supportées)
const poolConfig = {
  ...dbConfig,
  connectionLimit: 10,        // Maximum 10 connexions simultanées
  idleTimeout: 300000,        // 5 minutes avant fermeture connexion inactive
  queueLimit: 0,              // Pas de limite sur la queue
};

// Validation des variables d'environnement obligatoires (production seulement)
function validateEnvironmentVariables() {
  if (!isProduction) return;

  // Mot de passe vide accepté seulement s'il est écrit (DB_PASSWORD=) et pour une base sur la même
  // machine : c'est WAMP (root sans mot de passe) quand on lance la version de production en local.
  const motDePasseVideAccepte = process.env.DB_PASSWORD === '' && estHoteLocal(dbConfig.host);
  const requiredVars = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'];
  const missingVars = requiredVars.filter(varName =>
    !process.env[varName] && !(varName === 'DB_PASSWORD' && motDePasseVideAccepte));
  if (missingVars.length > 0) {
    throw new Error(`Variables d'environnement manquantes pour la base : ${missingVars.join(', ')}`);
  }
  if (!estHoteLocal(dbConfig.host) && !caCert) {
    throw new Error(`DB_CA_CERT obligatoire pour une base distante (${dbConfig.host}) : sans lui, l'identité du serveur n'est pas vérifiée`);
  }
}

export async function connectDB() {
  try {
    // Valider les variables d'environnement
    validateEnvironmentVariables();

    if (!connectionPool) {
      connectionPool = mysql.createPool(poolConfig);
    }
    return connectionPool;
  } catch (error) {
    console.error('Erreur de connexion à la base :', error.message);
    throw error;
  }
}

export async function closeDB() {
  if (connectionPool) {
    await connectionPool.end();
    connectionPool = null;
    console.log('🔌 Pool de connexions fermé');
  }
}

export async function getDbConnection() {
  validateEnvironmentVariables();
  return await mysql.createConnection(dbConfig);
}
