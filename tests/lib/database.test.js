// Configuration de la connexion MySQL de production : le certificat du serveur
// est obligatoire (sans lui, un serveur usurpé ne serait pas détecté).
import { describe, it, expect, vi, afterEach } from 'vitest';

const mysql = vi.hoisted(() => ({ createPool: vi.fn(() => ({})), createConnection: vi.fn() }));
vi.mock('mysql2/promise', () => ({ default: mysql }));

// setup.js remplace connectDB par un refus : on recharge ici le vrai module,
// avec mysql2 simulé (aucune connexion réelle n'est tentée).
async function chargerEnProduction(env = {}) {
  vi.resetModules();
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('USE_LOCAL_DB', '');
  vi.stubEnv('AIVEN_HOST', 'mysql.exemple.com');
  vi.stubEnv('AIVEN_USER', 'app');
  vi.stubEnv('AIVEN_PASSWORD', 'secret');
  vi.stubEnv('AIVEN_DATABASE', 'onlinereports');
  vi.stubEnv('AIVEN_PORT', '3306');
  for (const [nom, valeur] of Object.entries(env)) vi.stubEnv(nom, valeur);
  return vi.importActual('../../lib/database.js');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  mysql.createPool.mockClear();
  vi.restoreAllMocks();
});

describe('connectDB en production', () => {
  it('refuse de démarrer sans AIVEN_CA_CERT', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { connectDB } = await chargerEnProduction();
    await expect(connectDB()).rejects.toThrow('AIVEN_CA_CERT');
    expect(mysql.createPool).not.toHaveBeenCalled();
  });

  it('avec le certificat : identité du serveur vérifiée (rejectUnauthorized)', async () => {
    const { connectDB } = await chargerEnProduction({ AIVEN_CA_CERT: '-----BEGIN CERTIFICATE-----\\nABC\\n-----END CERTIFICATE-----' });
    await connectDB();
    expect(mysql.createPool).toHaveBeenCalledWith(expect.objectContaining({
      ssl: expect.objectContaining({ rejectUnauthorized: true, ca: expect.stringContaining('BEGIN CERTIFICATE') }),
    }));
  });
});
