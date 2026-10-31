import { describe, it, expect } from 'vitest';
import { homeUrlFor } from '../../lib/auth-redirect.js';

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
