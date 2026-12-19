import { describe, it, expect } from 'vitest';
import { DROITS, aLeDroit, libelleRole } from '../../lib/droits.js';

// Rôles : 1 = admin entreprise, 2 = chef de chantier, 3 = conducteur de travaux, 4 = ouvrier
const ATTENDU = {
  gererEntreprise: [1],
  supprimerChantier: [1],
  annulerChantier: [1],
  gererChantier: [1, 2],
  tenirJournal: [1, 2, 3],
  ajouterPhoto: [1, 2, 3],
  validerPhoto: [1],
  declarerIncident: [1, 2, 3, 4],
  suivreBudget: [1, 2, 3],
  gererBudget: [1],
  pointer: [1, 2, 3],
  redigerRapport: [1, 2, 3],
  validerRapport: [1, 2],
  rapportValideASoumission: [1],
};

describe('DROITS', () => {
  it('ne contient que les droits connus', () => {
    expect(Object.keys(DROITS).sort()).toEqual(Object.keys(ATTENDU).sort());
  });

  for (const [droit, roles] of Object.entries(ATTENDU)) {
    for (const role of [1, 2, 3, 4]) {
      const autorise = roles.includes(role);
      it(`${droit} : rôle ${role} ${autorise ? 'autorisé' : 'refusé'}`, () => {
        expect(aLeDroit(role, droit)).toBe(autorise);
      });
    }
  }
});

describe('aLeDroit', () => {
  it('l’ouvrier ne peut que déclarer un incident', () => {
    const siens = Object.keys(DROITS).filter((droit) => aLeDroit(4, droit));
    expect(siens).toEqual(['declarerIncident']);
  });

  it('accepte un rôle en texte (session JWT)', () => {
    expect(aLeDroit('2', 'gererChantier')).toBe(true);
    expect(aLeDroit('3', 'gererChantier')).toBe(false);
  });

  it('refuse sans rôle', () => {
    for (const role of [undefined, null, '', 0, 'abc']) {
      expect(aLeDroit(role, 'pointer')).toBe(false);
    }
  });
});

describe('libelleRole', () => {
  it('lit les noms de RoleEntreprise quelle que soit leur écriture', () => {
    expect(libelleRole('chef_chantier')).toBe('Chef de chantier');
    expect(libelleRole('Chef chantier')).toBe('Chef de chantier');
    expect(libelleRole('conducteur_travaux')).toBe('Conducteur de travaux');
    expect(libelleRole('admin')).toBe('Administrateur');
    expect(libelleRole('inconnu')).toBe('inconnu');
  });
});
