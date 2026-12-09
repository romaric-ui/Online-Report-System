import { describe, it, expect, vi, afterEach } from 'vitest';
import { lireEntree, refuserJourDejaRempli, METEOS } from '../../lib/journal-chantier.js';
import { ConflictError, ValidationError } from '../../lib/errors/index.js';

afterEach(() => { vi.useRealTimers(); });

const leMercredi = () => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-09T10:00:00')); };

describe('lireEntree', () => {
  it('date par défaut : aujourd’hui ; textes rognés, vides à NULL', () => {
    leMercredi();
    expect(lireEntree({ resume: '  Coulage dalle  ', problemes: '   ' })).toEqual({
      date_journal: '2026-12-09', meteo: null, resume: 'Coulage dalle',
      travaux_realises: null, problemes: null, decisions: null, observations: null,
    });
  });

  it('refuse un jour à venir, accepte aujourd’hui et la veille', () => {
    leMercredi();
    expect(() => lireEntree({ date_journal: '2026-12-10' })).toThrow(ValidationError);
    expect(lireEntree({ date_journal: '2026-12-09' }).date_journal).toBe('2026-12-09');
    expect(lireEntree({ date_journal: '2026-12-08' }).date_journal).toBe('2026-12-08');
  });

  it('refuse une date inexistante ou mal formée', () => {
    for (const date of ['2026-02-30', '09/12/2026', 'demain']) {
      expect(() => lireEntree({ date_journal: date }), date).toThrow(ValidationError);
    }
  });

  it('météo : valeurs connues seulement', () => {
    for (const meteo of METEOS) expect(lireEntree({ meteo }).meteo).toBe(meteo);
    expect(() => lireEntree({ meteo: 'neige' })).toThrow(ValidationError);
  });

  it('texte trop long refusé', () => {
    expect(() => lireEntree({ resume: 'x'.repeat(501) })).toThrow(ValidationError);
    expect(() => lireEntree({ travaux_realises: 'x'.repeat(5001) })).toThrow(ValidationError);
  });
});

describe('refuserJourDejaRempli', () => {
  const repo = (existante) => ({ findOneBy: vi.fn(async () => existante) });

  it('409 si le jour a déjà une entrée', async () => {
    await expect(refuserJourDejaRempli(repo({ id_journal: 3 }), 5, '2026-12-09')).rejects.toThrow(ConflictError);
  });

  it('accepte un jour libre, ou l’entrée qu’on modifie elle-même', async () => {
    await expect(refuserJourDejaRempli(repo(null), 5, '2026-12-09')).resolves.toBeUndefined();
    await expect(refuserJourDejaRempli(repo({ id_journal: 3 }), 5, '2026-12-09', 3)).resolves.toBeUndefined();
  });
});
