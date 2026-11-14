// lib/database.js - Base locale (WAMP) en développement, base distante (variables AIVEN_*) en production
import mysql from 'mysql2/promise';

// Détection automatique de l'environnement
const useLocalDb = process.env.USE_LOCAL_DB === 'true';
const isProduction = process.env.NODE_ENV === 'production';
const useRemoteDb = isProduction && !useLocalDb;

// Certificat de l'autorité du serveur MySQL (contenu PEM, fourni par l'hébergeur de la base).
// Obligatoire en production : sans lui, la connexion resterait chiffrée mais un serveur
// usurpé ne serait pas détecté (l'app refuse donc de démarrer, voir validateEnvironmentVariables).
const caCert = process.env.AIVEN_CA_CERT?.replace(/\\n/g, '\n');

const dbConfig = useRemoteDb ? {
  host: process.env.AIVEN_HOST,
  user: process.env.AIVEN_USER,
  password: process.env.AIVEN_PASSWORD,
  database: process.env.AIVEN_DATABASE,
  port: parseInt(process.env.AIVEN_PORT, 10),
  ssl: { ca: caCert, rejectUnauthorized: true, minVersion: 'TLSv1.2' },
  connectTimeout: 30000,
} : {
  // Configuration DÉVELOPPEMENT - Local MySQL
  host: 'localhost',
  user: 'root',
  password: '',
  database: 'onlinereports',
  port: 3306,
  ssl: false,
  connectTimeout: 60000,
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

// Validation des variables d'environnement obligatoires
function validateEnvironmentVariables() {
  if (useRemoteDb) {
    const requiredVars = ['AIVEN_HOST', 'AIVEN_USER', 'AIVEN_PASSWORD', 'AIVEN_DATABASE', 'AIVEN_PORT', 'AIVEN_CA_CERT'];
    const missingVars = requiredVars.filter(varName => !process.env[varName]);

    if (missingVars.length > 0) {
      throw new Error(`Variables d'environnement manquantes pour la base : ${missingVars.join(', ')}`);
    }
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
    console.error(`Erreur de connexion à la base ${useRemoteDb ? 'distante' : 'locale'} :`, error.message);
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
