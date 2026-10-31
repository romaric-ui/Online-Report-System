import { describe, it, expect } from 'vitest';
import { jourLocal, jourDecale } from '../../lib/dates.js';

// Fuseau des tests : Africa/Porto-Novo (UTC+1), voir vitest.config.mjs
describe('jourLocal', () => {
  it('une DATE MySQL sérialisée en UTC reste le bon jour', () => {
    // Le 15 janvier à minuit heure locale arrive de l'API comme le 14 à 23 h UTC
    expect(jourLocal('2026-01-14T23:00:00.000Z')).toBe('2026-01-15');
    expect(jourLocal(new Date(2026, 0, 15))).toBe('2026-01-15');
  });

  it('rend telle quelle une chaîne AAAA-MM-JJ', () => {
    expect(jourLocal('2026-02-28')).toBe('2026-02-28');
  });

  it('chaîne vide pour une date invalide', () => {
    expect(jourLocal('pas une date')).toBe('');
    expect(jourLocal(new Date('x'))).toBe('');
  });

  it('complète mois et jour sur deux chiffres', () => {
    expect(jourLocal(new Date(2026, 2, 5))).toBe('2026-03-05');
  });
});

describe('jourDecale', () => {
  it('avance et recule de n jours', () => {
    expect(jourDecale(1, '2026-01-15')).toBe('2026-01-16');
    expect(jourDecale(-15, '2026-01-15')).toBe('2025-12-31');
  });

  it('passe les fins de mois et les années bissextiles', () => {
    expect(jourDecale(1, '2028-02-28')).toBe('2028-02-29');
    expect(jourDecale(1, '2026-02-28')).toBe('2026-03-01');
    expect(jourDecale(1, '2026-12-31')).toBe('2027-01-01');
  });

  it('part d’un Date local', () => {
    expect(jourDecale(7, new Date(2026, 9, 31))).toBe('2026-11-07');
  });
});
