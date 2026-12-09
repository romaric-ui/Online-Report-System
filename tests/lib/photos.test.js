import { describe, it, expect } from 'vitest';
import { erreurPhoto, peutSupprimerPhoto, PHOTO_TAILLE_MAX } from '../../lib/photos.js';
import { sessionMembre } from '../helpers/api.js';

const fichier = (type, size) => ({ type, size });

describe('erreurPhoto', () => {
  it('accepte JPG, PNG et WebP jusqu’à 15 Mo', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
      expect(erreurPhoto(fichier(type, PHOTO_TAILLE_MAX))).toBe('');
    }
  });

  it('refuse une photo de plus de 15 Mo, en indiquant sa taille', () => {
    expect(erreurPhoto(fichier('image/jpeg', 20 * 1024 * 1024))).toBe('Photo trop volumineuse (20 Mo, 15 Mo maximum).');
  });

  it('refuse les autres formats (HEIC, GIF, SVG, type inconnu)', () => {
    for (const type of ['image/heic', 'image/gif', 'image/svg+xml', '']) {
      expect(erreurPhoto(fichier(type, 1000)), type).toBe('Format non accepté : JPG, PNG ou WebP.');
    }
  });

  it('rien à dire sans fichier', () => {
    expect(erreurPhoto(null)).toBe('');
  });
});

describe('peutSupprimerPhoto', () => {
  const photo = (validee) => ({ prise_par: 10, validee_le: validee ? '2026-12-08 10:00:00' : null });

  it('non validée : son auteur, l’admin et le chef ; pas un autre conducteur ni l’ouvrier', () => {
    expect(peutSupprimerPhoto(photo(false), sessionMembre(3, 1, 10))).toBe(true);
    expect(peutSupprimerPhoto(photo(false), sessionMembre(3, 1, 11))).toBe(false);
    expect(peutSupprimerPhoto(photo(false), sessionMembre(1, 1, 11))).toBe(true);
    expect(peutSupprimerPhoto(photo(false), sessionMembre(2, 1, 11))).toBe(true);
    expect(peutSupprimerPhoto(photo(false), sessionMembre(4, 1, 10))).toBe(false);
  });

  it('validée : l’admin seul, même pas son auteur', () => {
    expect(peutSupprimerPhoto(photo(true), sessionMembre(1, 1, 11))).toBe(true);
    for (const role of [2, 3]) expect(peutSupprimerPhoto(photo(true), sessionMembre(role, 1, 10))).toBe(false);
  });

  it('sans session : refusé', () => {
    expect(peutSupprimerPhoto(photo(false), null)).toBe(false);
  });
});
