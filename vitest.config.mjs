import { defineConfig } from 'vitest/config';

// Fuseau fixe : les tests de dates (DATE MySQL à minuit heure locale) donnent le même résultat partout.
// Afrique de l'Ouest (UTC+1), en avance sur UTC comme les utilisateurs : c'est là que toISOString() décale.
process.env.TZ = 'Africa/Porto-Novo';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    setupFiles: ['tests/setup.js'],
    env: {
      TZ: 'Africa/Porto-Novo',
      NEXTAUTH_SECRET: 'secret-de-test',
      UPLOADS_DIR: 'storage-test/uploads',
    },
    restoreMocks: true,
  },
});
