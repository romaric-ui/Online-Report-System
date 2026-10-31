import { describe, it, expect } from 'vitest';
import path from 'path';
import {
  STORAGE_ROOT, cheminDisque, segmentsDepuisUrl, extensionImage, nomUnique,
} from '../../lib/fichiers.js';
import { NotFoundError, ValidationError } from '../../lib/errors/index.js';

describe('cheminDisque', () => {
  it('reste dans le stockage privé', () => {
    const chemin = cheminDisque(['chantiers', '12', 'photos', 'a.jpg']);
    expect(chemin).toBe(path.join(STORAGE_ROOT, 'chantiers', '12', 'photos', 'a.jpg'));
  });

  it('refuse toute remontée de dossier ou chemin absolu', () => {
    const essais = [
      ['..', 'secret.env'],
      ['chantiers', '..', '..', '.env'],
      ['chantiers', '12', '..a.jpg'],
      ['/etc', 'passwd'],
      ['C:', 'Windows'],
      ['chantiers', 'a/b.jpg'],
      ['chantiers', 'a\\b.jpg'],
      ['.env'],
      [],
    ];
    for (const segments of essais) {
      expect(() => cheminDisque(segments), JSON.stringify(segments)).toThrow(NotFoundError);
    }
  });
});

describe('segmentsDepuisUrl', () => {
  it('découpe une adresse /uploads/', () => {
    expect(segmentsDepuisUrl('/uploads/chantiers/12/x.jpg')).toEqual(['chantiers', '12', 'x.jpg']);
  });

  it('ignore toute autre adresse', () => {
    expect(segmentsDepuisUrl('/images/x.jpg')).toBeNull();
    expect(segmentsDepuisUrl('https://exemple.com/uploads/x.jpg')).toBeNull();
    expect(segmentsDepuisUrl(null)).toBeNull();
  });
});

describe('extensionImage', () => {
  it('déduit l’extension du type MIME', () => {
    expect(extensionImage('image/jpeg')).toBe('jpg');
    expect(extensionImage('IMAGE/PNG')).toBe('png');
    expect(extensionImage('image/webp')).toBe('webp');
  });

  it('refuse le SVG et les autres types', () => {
    for (const t of ['image/svg+xml', 'text/html', 'application/pdf', '', undefined]) {
      expect(() => extensionImage(t)).toThrow(ValidationError);
    }
  });
});

describe('nomUnique', () => {
  it('produit un nom sûr et différent à chaque appel', () => {
    const a = nomUnique('jpg');
    const b = nomUnique('jpg');
    expect(a).toMatch(/^\d+_[a-f0-9]{16}\.jpg$/);
    expect(a).not.toBe(b);
  });
});
