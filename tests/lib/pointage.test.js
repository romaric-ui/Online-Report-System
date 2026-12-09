import { describe, it, expect } from 'vitest';
import { plage, chevauchent, libellePlage, champsModifies } from '../../lib/pointage.js';

const p = (arrivee, depart, statut = 'present') => ({ heure_arrivee: arrivee, heure_depart: depart, statut });

describe('plage et chevauchent', () => {
  it('08:00-15:00 puis 15:00-18:00 : à la suite, pas de chevauchement', () => {
    expect(chevauchent(p('08:00', '15:00'), p('15:00', '18:00'))).toBe(false);
    expect(chevauchent(p('15:00', '18:00'), p('08:00:00', '15:00:00'))).toBe(false);
  });

  it('14:00-18:00 chevauche 08:00-15:00 ; une plage incluse aussi', () => {
    expect(chevauchent(p('08:00', '15:00'), p('14:00', '18:00'))).toBe(true);
    expect(chevauchent(p('08:00', '15:00'), p('10:00', '11:00'))).toBe(true);
  });

  it('sans heure de départ : occupé jusqu’à la fin de la journée', () => {
    expect(plage(p('08:00', null))).toEqual([480, 1440]);
    expect(chevauchent(p('08:00', null), p('16:00', '18:00'))).toBe(true);
    expect(chevauchent(p('16:00', null), p('08:00', '15:00'))).toBe(false);
  });

  it('absent, congé ou sans heure d’arrivée : aucune plage', () => {
    expect(plage(p('08:00', '15:00', 'absent'))).toBeNull();
    expect(plage(p('08:00', '15:00', 'conge'))).toBeNull();
    expect(plage(p(null, null))).toBeNull();
    expect(chevauchent(p('08:00', '15:00', 'absent'), p('09:00', '12:00'))).toBe(false);
  });

  it('retard compte comme une présence', () => {
    expect(chevauchent(p('09:00', '15:00', 'retard'), p('10:00', '12:00'))).toBe(true);
  });
});

describe('libellePlage', () => {
  it('« 08:00-15:00 », ou « depuis 08:00 » sans départ', () => {
    expect(libellePlage(p('08:00:00', '15:00:00'))).toBe('08:00-15:00');
    expect(libellePlage(p('08:00', null))).toBe('depuis 08:00');
  });
});

describe('champsModifies', () => {
  it('compare les heures en HH:MM, la note vide comme absente', () => {
    const base = { heure_arrivee: '07:30:00', heure_depart: '16:00:00', statut: 'present', note: null };
    expect(champsModifies(base, { heure_arrivee: '07:30', heure_depart: '16:00', statut: 'present', note: '' })).toEqual([]);
    expect(champsModifies(base, { heure_arrivee: '07:30', heure_depart: '17:00', statut: 'retard', note: null }))
      .toEqual(['heure_depart', 'statut']);
  });
});
