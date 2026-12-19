import { describe, it, expect } from 'vitest';
import { codeLimiteAtteinte, lireErreurConnexion, messageAttente } from '../../lib/erreur-connexion.js';

// Constat 3.4 : la page affichait toujours « 15 minutes », quel que soit le temps restant
describe('erreur de connexion bloquée', () => {
  it('le code porte les secondes restantes, arrondies au-dessus, au moins 1', () => {
    expect(codeLimiteAtteinte(719.2)).toBe('RATE_LIMITED:720');
    expect(codeLimiteAtteinte(-3)).toBe('RATE_LIMITED:1');
    expect(lireErreurConnexion('RATE_LIMITED:720')).toEqual({ code: 'RATE_LIMITED', secondes: 720 });
  });

  it('autres codes, ou secondes illisibles : pas de temps', () => {
    expect(lireErreurConnexion('CredentialsSignin')).toEqual({ code: 'CredentialsSignin', secondes: null });
    expect(lireErreurConnexion('RATE_LIMITED:abc')).toEqual({ code: 'RATE_LIMITED', secondes: null });
    expect(lireErreurConnexion(undefined)).toEqual({ code: '', secondes: null });
  });

  it('message : minutes arrondies au-dessus, secondes sous la minute', () => {
    expect(messageAttente(720)).toBe('Trop de tentatives. Réessayez dans 12 minutes.');
    expect(messageAttente(61)).toBe('Trop de tentatives. Réessayez dans 2 minutes.');
    expect(messageAttente(60)).toBe('Trop de tentatives. Réessayez dans 1 minute.');
    expect(messageAttente(45)).toBe('Trop de tentatives. Réessayez dans 45 secondes.');
    expect(messageAttente(1)).toBe('Trop de tentatives. Réessayez dans 1 seconde.');
    expect(messageAttente(null)).toBe('Trop de tentatives. Réessayez dans quelques minutes.');
  });
});
