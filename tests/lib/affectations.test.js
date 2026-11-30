import { describe, it, expect } from 'vitest';
import { couvre, estTerminee, extensionPourJour, chevauche, libellePeriode } from '../../lib/affectations.js';
import { estJourValide } from '../../lib/dates.js';

// Deux périodes séparées : octobre (terminée) et à partir du 15 novembre (sans fin)
const OCTOBRE = { id_affectation: 1, date_debut: '2026-10-01', date_fin: '2026-10-31' };
const NOVEMBRE = { id_affectation: 2, date_debut: '2026-11-15', date_fin: null };

describe('couvre / estTerminee', () => {
  it('bornes incluses ; sans fin, couvre tout jour à partir du début', () => {
    expect(couvre(OCTOBRE, '2026-10-01')).toBe(true);
    expect(couvre(OCTOBRE, '2026-10-31')).toBe(true);
    expect(couvre(OCTOBRE, '2026-11-01')).toBe(false);
    expect(couvre(NOVEMBRE, '2027-06-01')).toBe(true);
    expect(couvre(NOVEMBRE, '2026-11-14')).toBe(false);
  });

  it('lit une date mysql2 (Date à minuit local) ou JSON (ISO UTC) comme le même jour', () => {
    expect(couvre({ date_debut: new Date(2026, 10, 15), date_fin: null }, '2026-11-15')).toBe(true);
    // 15 novembre minuit à UTC+1, sérialisé en JSON
    expect(couvre({ date_debut: '2026-11-14T23:00:00.000Z', date_fin: null }, '2026-11-15')).toBe(true);
  });

  it('terminée seulement si la fin est passée', () => {
    expect(estTerminee(OCTOBRE, '2026-11-01')).toBe(true);
    expect(estTerminee(OCTOBRE, '2026-10-31')).toBe(false);
    expect(estTerminee(NOVEMBRE, '2030-01-01')).toBe(false);
  });
});

describe('extensionPourJour', () => {
  it('rien à faire si le jour est couvert ou sans affectation', () => {
    expect(extensionPourJour([OCTOBRE, NOVEMBRE], '2026-10-10')).toBeNull();
    expect(extensionPourJour([], '2026-10-10')).toBeNull();
  });

  it('jour après une période terminée : sa fin est repoussée à ce jour', () => {
    expect(extensionPourJour([NOVEMBRE, OCTOBRE], '2026-11-05')).toEqual({ id_affectation: 1, date_fin: '2026-11-05' });
  });

  it('jour avant toutes les périodes : le début de la première est avancé', () => {
    expect(extensionPourJour([NOVEMBRE, OCTOBRE], '2026-09-20')).toEqual({ id_affectation: 1, date_debut: '2026-09-20' });
    expect(extensionPourJour([NOVEMBRE], '2026-11-10')).toEqual({ id_affectation: 2, date_debut: '2026-11-10' });
  });
});

describe('chevauche', () => {
  it('périodes communes, bornes comprises ; fin vide = sans fin', () => {
    expect(chevauche('2026-10-01', '2026-10-31', '2026-10-31', null)).toBe(true);
    expect(chevauche('2026-10-01', '2026-10-31', '2026-11-01', null)).toBe(false);
    expect(chevauche('2026-12-01', null, '2026-10-01', null)).toBe(true);
    expect(chevauche('2026-09-01', '2026-09-30', '2026-10-01', '2026-10-31')).toBe(false);
  });
});

describe('libellePeriode', () => {
  it('début seul, à venir, ou période fermée', () => {
    expect(libellePeriode(NOVEMBRE, '2026-11-30')).toBe('depuis le 15 nov. 2026');
    expect(libellePeriode(NOVEMBRE, '2026-11-01')).toBe('à partir du 15 nov. 2026');
    expect(libellePeriode(OCTOBRE, '2026-11-30')).toBe('du 1 oct. 2026 au 31 oct. 2026');
  });
});

describe('estJourValide', () => {
  it('refuse un jour inexistant ou mal formé', () => {
    expect(estJourValide('2026-02-28')).toBe(true);
    for (const jour of ['2026-02-30', '30/10/2026', '2026-1-5', '', null, 20261030]) {
      expect(estJourValide(jour), String(jour)).toBe(false);
    }
  });
});
