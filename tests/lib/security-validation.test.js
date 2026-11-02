import { describe, it, expect } from 'vitest';
import {
  validateEmail, validatePassword, validateName, validateId, echapperHtml, getClientIp,
} from '../../lib/security.js';

describe('validateEmail', () => {
  it('normalise un email valide', () => {
    expect(validateEmail('  Chef@Chantier.BJ ')).toEqual({ isValid: true, value: 'chef@chantier.bj' });
  });

  it('refuse un email absent ou mal formé', () => {
    for (const e of [undefined, '', 'chef', 'chef@', '@chantier.bj', 42]) {
      expect(validateEmail(e).isValid).toBe(false);
    }
  });

  it('refuse un email de plus de 150 caractères', () => {
    expect(validateEmail(`${'a'.repeat(64)}@${'b'.repeat(80)}.com`).isValid).toBe(false);
  });
});

describe('validatePassword', () => {
  it('accepte un mot de passe conforme', () => {
    expect(validatePassword('Beton2026x').isValid).toBe(true);
  });

  it('refuse un mot de passe trop court, trop long ou incomplet', () => {
    expect(validatePassword('Ab1').isValid).toBe(false);
    expect(validatePassword(`Ab1${'x'.repeat(130)}`).isValid).toBe(false);
    expect(validatePassword('beton2026x').isValid).toBe(false); // pas de majuscule
    expect(validatePassword('BETON2026X').isValid).toBe(false); // pas de minuscule
    expect(validatePassword('BetonArmeX').isValid).toBe(false); // pas de chiffre
  });

  it('refuse les mots de passe courants', () => {
    for (const p of ['Password1', '123456Ab', 'Qwerty123', 'Admin2026']) {
      expect(validatePassword(p).isValid).toBe(false);
    }
  });
});

describe('validateName', () => {
  it('accepte accents, tirets et apostrophes', () => {
    expect(validateName(" Adandé-N'Dri ").value).toBe("Adandé-N'Dri");
  });

  it('refuse un nom trop court ou avec des balises', () => {
    expect(validateName('A').isValid).toBe(false);
    expect(validateName('<script>').isValid).toBe(false);
  });
});

describe('validateId', () => {
  it('accepte un entier positif', () => {
    expect(validateId('12').value).toBe(12);
    expect(validateId(12).value).toBe(12);
    expect(validateId(' 7 ').value).toBe(7);
  });

  it('refuse zéro, négatif ou texte', () => {
    for (const id of [0, '-3', 'abc', undefined]) expect(validateId(id).isValid).toBe(false);
  });

  it('refuse un nombre suivi d’autre chose, décimal ou hors des entiers sûrs', () => {
    for (const id of ['12abc', '1 OR 1=1', '3.5', 3.5, '1e3', '99999999999999999999']) {
      expect(validateId(id).isValid).toBe(false);
    }
  });
});

describe('echapperHtml', () => {
  it('neutralise les balises et les guillemets', () => {
    expect(echapperHtml('<script>alert("x")</script>'))
      .toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    expect(echapperHtml(`l'eau & "le" béton`)).toBe('l&#39;eau &amp; &quot;le&quot; béton');
  });

  it('échappe & en premier (pas de double échappement raté)', () => {
    expect(echapperHtml('&lt;')).toBe('&amp;lt;');
  });

  it('chaîne vide pour null ou undefined', () => {
    expect(echapperHtml(null)).toBe('');
    expect(echapperHtml(undefined)).toBe('');
  });
});

describe('getClientIp', () => {
  it('lit le premier élément de x-forwarded-for (objet Headers)', () => {
    const h = new Headers({ 'x-forwarded-for': '41.85.1.2, 10.0.0.1' });
    expect(getClientIp(h)).toBe('41.85.1.2');
  });

  it('lit un objet simple (requête NextAuth)', () => {
    expect(getClientIp({ 'x-real-ip': '41.85.1.3' })).toBe('41.85.1.3');
  });

  it('« unknown » sans en-tête', () => {
    expect(getClientIp(new Headers())).toBe('unknown');
    expect(getClientIp(undefined)).toBe('unknown');
  });
});
