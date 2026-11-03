// Chargé avant chaque fichier de test (vitest.config.mjs, setupFiles).
// Aucun test ne doit atteindre la vraie base locale (le journal de sécurité y écrirait) :
// toute connexion est refusée, sauf dans les fichiers qui simulent lib/database.js eux-mêmes.
import { vi } from 'vitest';

vi.mock('../lib/database.js', async (original) => {
  const refus = async () => { throw new Error('Base réelle interdite dans les tests : simulez lib/database.js'); };
  return { ...(await original()), connectDB: vi.fn(refus), getDbConnection: vi.fn(refus) };
});
