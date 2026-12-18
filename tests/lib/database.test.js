// Configuration de la connexion MySQL : variables DB_* obligatoires en production,
// certificat du serveur exigé pour une base distante (sans lui, un serveur usurpé ne serait
// pas détecté), connexion directe pour une base sur la même machine (Hostinger : 127.0.0.1).
import { describe, it, expect, vi, afterEach } from 'vitest';

const mysql = vi.hoisted(() => ({ createPool: vi.fn(() => ({})), createConnection: vi.fn() }));
vi.mock('mysql2/promise', () => ({ default: mysql }));

const CERTIFICAT = '-----BEGIN CERTIFICATE-----\\nABC\\n-----END CERTIFICATE-----';

// setup.js remplace connectDB par un refus : on recharge ici le vrai module,
// avec mysql2 simulé (aucune connexion réelle n'est tentée).
async function charger(nodeEnv, env = {}) {
  vi.resetModules();
  vi.stubEnv('NODE_ENV', nodeEnv);
  for (const nom of ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'DB_PORT', 'DB_CA_CERT']) {
    vi.stubEnv(nom, undefined);
  }
  for (const [nom, valeur] of Object.entries(env)) vi.stubEnv(nom, valeur);
  return vi.importActual('../../lib/database.js');
}

const HOSTINGER = {
  DB_HOST: '127.0.0.1',
  DB_USER: 'u1_app',
  DB_PASSWORD: 'secret',
  DB_NAME: 'u1_base',
};

const configDuPool = () => mysql.createPool.mock.calls[0][0];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  mysql.createPool.mockClear();
  vi.restoreAllMocks();
});

describe('connectDB en production', () => {
  it('base sur la même machine (127.0.0.1) : connexion sans certificat', async () => {
    const { connectDB } = await charger('production', HOSTINGER);
    await connectDB();
    expect(configDuPool()).toMatchObject({ host: '127.0.0.1', user: 'u1_app', database: 'u1_base', port: 3306 });
    expect(configDuPool().ssl).toBeUndefined();
  });

  it('base distante sans certificat : refuse de démarrer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { connectDB } = await charger('production', { ...HOSTINGER, DB_HOST: 'srv1.exemple.com' });
    await expect(connectDB()).rejects.toThrow('DB_CA_CERT');
    expect(mysql.createPool).not.toHaveBeenCalled();
  });

  it('base distante avec certificat : identité du serveur vérifiée (rejectUnauthorized)', async () => {
    const { connectDB } = await charger('production', { ...HOSTINGER, DB_HOST: 'srv1.exemple.com', DB_CA_CERT: CERTIFICAT });
    await connectDB();
    expect(configDuPool().ssl).toMatchObject({ rejectUnauthorized: true, ca: expect.stringContaining('BEGIN CERTIFICATE') });
  });

  it('variable manquante : refuse de démarrer en la nommant, sans valeur de WAMP', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { connectDB } = await charger('production', { ...HOSTINGER, DB_PASSWORD: undefined, DB_NAME: undefined });
    await expect(connectDB()).rejects.toThrow('DB_PASSWORD, DB_NAME');
    expect(mysql.createPool).not.toHaveBeenCalled();
  });

  it('mot de passe vide écrit (WAMP) : accepté pour une base sur la même machine', async () => {
    const { connectDB } = await charger('production', { ...HOSTINGER, DB_HOST: 'localhost', DB_PASSWORD: '' });
    await connectDB();
    expect(configDuPool()).toMatchObject({ host: 'localhost', password: '' });
  });

  it('mot de passe vide : refusé pour une base distante, même avec certificat', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { connectDB } = await charger('production', { ...HOSTINGER, DB_HOST: 'srv1.exemple.com', DB_CA_CERT: CERTIFICAT, DB_PASSWORD: '' });
    await expect(connectDB()).rejects.toThrow('DB_PASSWORD');
  });
});

describe('connectDB en développement', () => {
  it('sans variable : base locale de WAMP', async () => {
    const { connectDB } = await charger('development');
    await connectDB();
    expect(configDuPool()).toMatchObject({ host: 'localhost', user: 'root', password: '', database: 'onlinereports', port: 3306 });
  });

  it('variables DB_* prises en compte', async () => {
    const { connectDB } = await charger('development', { DB_HOST: '127.0.0.1', DB_NAME: 'autre', DB_PORT: '3307' });
    await connectDB();
    expect(configDuPool()).toMatchObject({ host: '127.0.0.1', database: 'autre', port: 3307 });
  });
});

describe('estHoteLocal', () => {
  it.each(['localhost', '127.0.0.1', '::1', ' LocalHost '])('%s : même machine', async (hote) => {
    const { estHoteLocal } = await charger('development');
    expect(estHoteLocal(hote)).toBe(true);
  });

  it.each(['srv1593.hstgr.io', '10.0.0.5', '', undefined])('%s : distant', async (hote) => {
    const { estHoteLocal } = await charger('development');
    expect(estHoteLocal(hote)).toBe(false);
  });
});
