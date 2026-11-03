import { describe, it, expect } from 'vitest';
import { nouveauNonce, politiqueContenu, entetesCommuns, adresseHttps } from '../../lib/entetes-securite.js';

const directive = (csp, nom) => csp.split('; ').find((d) => d.startsWith(nom + ' '));

describe('Content-Security-Policy', () => {
  it('production : seuls les scripts portant le nonce, ni inline ni eval', () => {
    const scripts = directive(politiqueContenu('abc', { production: true }), 'script-src');
    expect(scripts).toContain("'nonce-abc'");
    expect(scripts).toContain("'strict-dynamic'");
    expect(scripts).not.toContain('unsafe-inline');
    expect(scripts).not.toContain('unsafe-eval');
  });

  it('eval autorisé en développement seulement (rechargement à chaud)', () => {
    expect(directive(politiqueContenu('abc', { production: false }), 'script-src')).toContain("'unsafe-eval'");
  });

  it('pas d\'affichage dans une iframe, pas de plugin, HTTPS forcé en production', () => {
    const csp = politiqueContenu('abc', { production: true });
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain('upgrade-insecure-requests');
    expect(politiqueContenu('abc', { production: false })).not.toContain('upgrade-insecure-requests');
  });

  it('nonce aléatoire de 128 bits, différent à chaque appel', () => {
    const a = nouveauNonce();
    expect(atob(a)).toHaveLength(16);
    expect(nouveauNonce()).not.toBe(a);
  });
});

describe('En-têtes communs', () => {
  it('HSTS en production uniquement', () => {
    expect(entetesCommuns({ production: true })['Strict-Transport-Security']).toBe('max-age=63072000; includeSubDomains');
    expect(entetesCommuns({ production: false })).not.toHaveProperty('Strict-Transport-Security');
  });

  it('nosniff, iframe refusée, filtre XSS obsolète désactivé', () => {
    const e = entetesCommuns({ production: true });
    expect(e['X-Content-Type-Options']).toBe('nosniff');
    expect(e['X-Frame-Options']).toBe('DENY');
    expect(e['X-XSS-Protection']).toBe('0');
    expect(e['Permissions-Policy']).toContain('camera=()');
  });
});

describe('Passage en HTTPS', () => {
  // URL vue par Next derrière un proxy : hôte local du serveur ; le vrai domaine est dans les en-têtes
  const url = new URL('http://localhost:3000/chantiers?id=5');
  const entetes = (e) => new Headers(e);
  const prod = { production: true };

  it('requête HTTP signalée par le proxy en production : renvoyée vers le domaine en HTTPS', () => {
    expect(adresseHttps(url, entetes({ 'x-forwarded-proto': 'http', host: 'projectra.com' }), prod))
      .toBe('https://projectra.com/chantiers?id=5');
    expect(adresseHttps(url, entetes({ 'x-forwarded-proto': 'http', host: 'interne:3000', 'x-forwarded-host': 'projectra.com' }), prod))
      .toBe('https://projectra.com/chantiers?id=5');
  });

  it('déjà en HTTPS, en développement ou en local : pas de redirection', () => {
    expect(adresseHttps(url, entetes({ 'x-forwarded-proto': 'https', host: 'projectra.com' }), prod)).toBeNull();
    expect(adresseHttps(url, entetes({ 'x-forwarded-proto': 'http', host: 'projectra.com' }), { production: false })).toBeNull();
    expect(adresseHttps(url, entetes({ 'x-forwarded-proto': 'http', host: 'localhost:3000' }), prod)).toBeNull();
    expect(adresseHttps(url, entetes({ host: 'projectra.com' }), prod)).toBeNull();
  });
});
