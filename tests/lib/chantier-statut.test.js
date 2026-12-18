import { describe, it, expect } from 'vitest';
import {
  actionsPossibles, appliquerAction, differences, dureePause, estClos, exigerChantierOuvert, jourEnPause, lireModification,
  lirePause,
} from '../../lib/chantier-statut.js';
import { aLeDroit } from '../../lib/droits.js';
import { ConflictError, ValidationError } from '../../lib/errors/index.js';

const AUJOURDHUI = '2026-12-18';

describe('lireModification', () => {
  it('ne garde que les champs du formulaire, rognés, vides à NULL', () => {
    expect(lireModification({ nom: '  Rénovation complète ', ville: '', progression: 90, budget_prevu: 1, statut: 'termine' }))
      .toEqual({ nom: 'Rénovation complète', ville: null });
  });

  it('refuse un nom vide, une date inexistante, un email invalide, un texte trop long', () => {
    expect(() => lireModification({ nom: '  ' })).toThrow('La nature des travaux est requise');
    expect(() => lireModification({ date_debut: '2026-02-30' })).toThrow(ValidationError);
    expect(() => lireModification({ client_email: 'pas-un-email' })).toThrow('Email du client invalide');
    expect(() => lireModification({ reference: 'x'.repeat(51) })).toThrow(/dépasse 50/);
  });
});

describe('differences', () => {
  it('compare les dates au jour près (mysql2 renvoie un Date) et ignore vide contre null', () => {
    const actuel = { date_debut: new Date(2026, 0, 15), ville: null, nom: 'A' };
    expect(differences(actuel, { date_debut: '2026-01-15', ville: '', nom: 'B' }))
      .toEqual([{ champ: 'nom', avant: 'A', apres: 'B' }]);
  });
});

describe('appliquerAction', () => {
  const chantier = (statut, extra = {}) => ({ statut, date_debut: '2026-12-01', date_fin_prevue: '2027-03-01', ...extra });

  it('refuse une transition impossible (409) et une action inconnue (400)', () => {
    expect(() => appliquerAction(chantier('termine'), 'pause', { aujourdhui: AUJOURDHUI })).toThrow(ConflictError);
    expect(() => appliquerAction(chantier('en_cours'), 'reprendre', { aujourdhui: AUJOURDHUI })).toThrow(ConflictError);
    expect(() => appliquerAction(chantier('en_cours'), 'archiver', { aujourdhui: AUJOURDHUI })).toThrow(ValidationError);
  });

  it('démarrer avant la date prévue avance le début ; après, il reste', () => {
    expect(appliquerAction(chantier('planifie', { date_debut: '2027-01-10' }), 'demarrer', { aujourdhui: AUJOURDHUI }).maj)
      .toEqual({ statut: 'en_cours', date_debut: AUJOURDHUI });
    expect(appliquerAction(chantier('planifie'), 'demarrer', { aujourdhui: AUJOURDHUI }).maj).toEqual({ statut: 'en_cours' });
  });

  it('terminer remplit la fin réelle, rouvrir la vide', () => {
    expect(appliquerAction(chantier('en_cours'), 'terminer', { aujourdhui: AUJOURDHUI }).maj)
      .toEqual({ statut: 'termine', date_fin_reelle: AUJOURDHUI });
    const { maj, changements } = appliquerAction(chantier('termine', { date_fin_reelle: '2026-12-10' }), 'rouvrir', { aujourdhui: AUJOURDHUI });
    expect(maj).toEqual({ statut: 'en_cours', date_fin_reelle: null });
    expect(changements).toContainEqual({ champ: 'date_fin_reelle', avant: '2026-12-10', apres: null });
  });

  it('reprendre repousse la fin prévue de la durée de la pause, seulement sur demande', () => {
    const pauseOuverte = { debut: '2026-12-08' }; // 10 jours de pause au 18
    expect(appliquerAction(chantier('en_pause'), 'reprendre', { aujourdhui: AUJOURDHUI, pauseOuverte, decalerFin: true }).maj)
      .toEqual({ statut: 'en_cours', date_fin_prevue: '2027-03-11' });
    expect(appliquerAction(chantier('en_pause'), 'reprendre', { aujourdhui: AUJOURDHUI, pauseOuverte }).maj)
      .toEqual({ statut: 'en_cours' });
  });
});

describe('pauses', () => {
  const pauses = [{ debut: '2026-12-08', fin: '2026-12-12' }, { debut: '2026-12-16', fin: null }];

  it('jours de pause : du début inclus à la reprise exclue, pause en cours sans fin', () => {
    expect(jourEnPause(pauses, '2026-12-07')).toBe(false);
    expect(jourEnPause(pauses, '2026-12-08')).toBe(true);
    expect(jourEnPause(pauses, '2026-12-11')).toBe(true);
    expect(jourEnPause(pauses, '2026-12-12')).toBe(false);
    expect(jourEnPause(pauses, '2026-12-20')).toBe(true);
  });

  it('durée en jours, jusqu’à aujourd’hui pour une pause en cours', () => {
    expect(dureePause(pauses[0])).toBe(4);
    expect(dureePause(pauses[1], AUJOURDHUI)).toBe(2);
  });

  it('mise en pause : motif connu, précision pour « Autre », reprise à venir', () => {
    expect(lirePause({ motif: 'intemperies' }, AUJOURDHUI)).toEqual({ motif: 'intemperies', detail: null, reprise_prevue: null });
    expect(() => lirePause({ motif: 'vacances' }, AUJOURDHUI)).toThrow('Choisissez le motif de la pause');
    expect(() => lirePause({ motif: 'autre', detail: ' ' }, AUJOURDHUI)).toThrow('Précisez le motif de la pause');
    expect(() => lirePause({ motif: 'materiaux', reprise_prevue: AUJOURDHUI }, AUJOURDHUI)).toThrow(/date à venir/);
  });
});

describe('actionsPossibles', () => {
  const peut = (role) => (droit) => aLeDroit(role, droit);

  it('le chef pause, reprend et termine ; seul l’admin annule et rouvre', () => {
    expect(actionsPossibles('en_cours', peut(2))).toEqual(['pause', 'terminer']);
    expect(actionsPossibles('en_cours', peut(1))).toEqual(['pause', 'terminer', 'annuler']);
    expect(actionsPossibles('termine', peut(2))).toEqual([]);
    expect(actionsPossibles('termine', peut(1))).toEqual(['rouvrir']);
    expect(actionsPossibles('en_cours', peut(3))).toEqual([]);
  });

  it('terminé et annulé sont clos', () => {
    expect(['planifie', 'en_cours', 'en_pause', 'termine', 'annule'].filter(estClos)).toEqual(['termine', 'annule']);
  });

  it('pointage et dépense : refusés (409) sur un chantier clos seulement', () => {
    for (const statut of ['planifie', 'en_cours', 'en_pause']) expect(() => exigerChantierOuvert({ statut }, 'x')).not.toThrow();
    expect(() => exigerChantierOuvert({ statut: 'termine' }, 'aucun pointage possible'))
      .toThrow('Ce chantier est terminé : aucun pointage possible. L’administrateur peut le rouvrir.');
    expect(() => exigerChantierOuvert({ statut: 'annule' }, 'x')).toThrow(ConflictError);
  });
});
