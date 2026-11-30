import { describe, it, expect } from 'vitest';
import { homeUrlFor, pageDeRetour, connexionPuisRetour } from '../../lib/auth-redirect.js';

describe('homeUrlFor', () => {
  it('admin de la plateforme → back-office', () => {
    expect(homeUrlFor({ role: 'admin', roleEntreprise: 1 })).toBe('/admin/dashboard');
  });

  it('admin entreprise → tableau de bord projet', () => {
    expect(homeUrlFor({ role: 'user', roleEntreprise: 1 })).toBe('/dashboard-projet');
  });

  it('autres membres et comptes particuliers → tableau de bord', () => {
    expect(homeUrlFor({ role: 'user', roleEntreprise: 2 })).toBe('/dashboard');
    expect(homeUrlFor({ role: 'user' })).toBe('/dashboard');
    expect(homeUrlFor(undefined)).toBe('/dashboard');
  });
});

describe('pageDeRetour', () => {
  const CODE = 'a'.repeat(32);

  it('accepte une page d’invitation', () => {
    expect(pageDeRetour(`/invitation/${CODE}`)).toBe(`/invitation/${CODE}`);
    expect(connexionPuisRetour(`/invitation/${CODE}`)).toBe(`/?login=true&suite=%2Finvitation%2F${CODE}`);
  });

  it('refuse toute autre adresse (pas de redirection ouverte après la connexion)', () => {
    for (const valeur of [
      null, undefined, '', '/dashboard', '/admin/dashboard', '//evil.example', 'https://evil.example/invitation/x',
      `/invitation/${CODE}/../../admin`, `/invitation/${CODE}?x=1`, `/invitation/${CODE.toUpperCase()}`, '/invitation/abc',
    ]) {
      expect(pageDeRetour(valeur), String(valeur)).toBeNull();
    }
  });
});
