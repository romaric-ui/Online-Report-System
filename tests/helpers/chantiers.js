import { vi } from 'vitest';
import { NotFoundError } from '../../lib/errors/index.js';

// Deux entreprises : le chantier 5 appartient à l'entreprise 1, le chantier 6 à l'entreprise 2.
export const CHANTIERS = {
  5: { id_chantier: 5, id_entreprise: 1, nom: 'Villa R+2' },
  6: { id_chantier: 6, id_entreprise: 2, nom: 'Immeuble voisin' },
};

/** Faux chantierRepo (findById lève NotFoundError comme le vrai). */
export function fauxChantierRepo() {
  return {
    findById: vi.fn(async (id) => {
      const c = CHANTIERS[id];
      if (!c) throw new NotFoundError('Chantier introuvable');
      return c;
    }),
    findOneBy: vi.fn(async (_where, [id]) => CHANTIERS[id] || null),
    updateProgression: vi.fn(async () => {}),
  };
}

/** Remet le faux dépôt dans son état initial entre deux tests. */
export function reinitialiser(repo) {
  const neuf = fauxChantierRepo();
  for (const cle of Object.keys(neuf)) repo[cle].mockReset().mockImplementation(neuf[cle].getMockImplementation());
}
