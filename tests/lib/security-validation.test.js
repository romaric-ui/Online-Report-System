import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  validateEmail, validatePassword, validateName, validateId, echapperHtml, getClientIp, proxysDeConfiance,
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
  afterEach(() => { vi.unstubAllEnvs(); });
  const xff = (valeur) => new Headers({ 'x-forwarded-for': valeur });

  it('un proxy (défaut) : adresse ajoutée par le proxy, à la fin de l\'en-tête', () => {
    expect(getClientIp(xff('41.85.1.2'))).toBe('41.85.1.2');
  });

  it('une fausse IP écrite par le client au début de l\'en-tête est ignorée', () => {
    expect(getClientIp(xff('1.2.3.4, 41.85.1.2'))).toBe('41.85.1.2');
    expect(getClientIp(xff('9.9.9.9, 8.8.8.8, 41.85.1.2'))).toBe('41.85.1.2');
  });

  it('deux proxys (CDN + Hostinger) : avant-dernier élément', () => {
    vi.stubEnv('PROXYS_DE_CONFIANCE', '2');
    expect(getClientIp(xff('1.2.3.4, 41.85.1.2, 172.16.0.9'))).toBe('41.85.1.2');
  });

  it('x-real-ip ignoré, objet simple accepté (requête NextAuth)', () => {
    expect(getClientIp({ 'x-real-ip': '41.85.1.3' })).toBe('unknown');
    expect(getClientIp({ 'x-forwarded-for': '1.2.3.4, 41.85.1.3' })).toBe('41.85.1.3');
  });

  it('« unknown » sans en-tête ou sans proxy déclaré (en-tête alors non fiable)', () => {
    expect(getClientIp(new Headers())).toBe('unknown');
    expect(getClientIp(undefined)).toBe('unknown');
    vi.stubEnv('PROXYS_DE_CONFIANCE', '0');
    expect(getClientIp(xff('41.85.1.2'))).toBe('unknown');
  });

  it('valeur invalide de PROXYS_DE_CONFIANCE : 1 par défaut', () => {
    vi.stubEnv('PROXYS_DE_CONFIANCE', 'abc');
    expect(proxysDeConfiance()).toBe(1);
    vi.stubEnv('PROXYS_DE_CONFIANCE', '-1');
    expect(proxysDeConfiance()).toBe(1);
  });
});
