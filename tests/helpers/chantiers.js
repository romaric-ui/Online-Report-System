import { vi } from 'vitest';
import { NotFoundError } from '../../lib/errors/index.js';

// Deux entreprises : le chantier 5 appartient à l'entreprise 1, le chantier 6 à l'entreprise 2.
export const CHANTIERS = {
  5: { id_chantier: 5, id_entreprise: 1, numero: 5, nom: 'Villa R+2' },
  6: { id_chantier: 6, id_entreprise: 2, numero: 6, nom: 'Immeuble voisin' },
};

// Table ChantierMembre simulée, « chantier:compte ». Par défaut le compte 10 (sessionMembre)
// est affecté au chantier 5 : un chef de chantier y a accès. Remise à zéro par reinitialiser().
const MEMBRES_PAR_DEFAUT = ['5:10'];
export const MEMBRES = new Set(MEMBRES_PAR_DEFAUT);

/** Faux chantierRepo (findById lève NotFoundError comme le vrai). */
export function fauxChantierRepo() {
  return {
    findById: vi.fn(async (id) => {
      const c = CHANTIERS[id];
      if (!c) throw new NotFoundError('Chantier introuvable');
      return c;
    }),
    findOneBy: vi.fn(async (_where, [id]) => CHANTIERS[id] || null),
    // Adresse /api/chantiers/[n] : dans ces tests, le numéro vaut l'identifiant et n'est pas filtré
    // par entreprise, pour que verifyChantierAcces réponde 403 sur le chantier 6 (défense en
    // profondeur) ; la recherche réelle par entreprise est testée dans tests/lib/tenant-chantier.test.js.
    idParNumero: vi.fn(async (_entreprise, numero) => (CHANTIERS[numero] ? numero : null)),
    updateProgression: vi.fn(async () => {}),
    raw: vi.fn(async (sql, params = []) => {
      if (sql.includes('FROM ChantierMembre WHERE id_chantier = ? AND id_utilisateur = ?')) {
        return MEMBRES.has(`${params[0]}:${params[1]}`) ? [{ 1: 1 }] : [];
      }
      return [];
    }),
  };
}

/** Remet le faux dépôt (et les affectations) dans leur état initial entre deux tests. */
export function reinitialiser(repo) {
  MEMBRES.clear();
  for (const m of MEMBRES_PAR_DEFAUT) MEMBRES.add(m);
  const neuf = fauxChantierRepo();
  for (const cle of Object.keys(neuf)) {
    if (repo[cle]) repo[cle].mockReset().mockImplementation(neuf[cle].getMockImplementation());
  }
}
