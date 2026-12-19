// Téléchargement des rapports PDF (guide de test 5.8 / 17.3) : `default` de jspdf n'est pas le constructeur
// dans toutes les versions de la bibliothèque (« jsPDF is not a constructor ») ; seuls les exports nommés
// `jsPDF` et `autoTable` sont fiables. Le logo doit être chargé en image, pas passé comme adresse.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const FICHIERS = [
  'src/app/chantiers/[id]/rapport-auto/page.jsx',
  'src/app/components/rapports/pdfInspection.js',
  'src/app/dashboard-projet/rapport-hebdo/page.jsx',
];

describe('génération des PDF', () => {
  it.each(FICHIERS)('%s : exports nommés de jspdf et jspdf-autotable', (fichier) => {
    const source = readFileSync(fichier, 'utf8');
    expect(source).toContain("const { jsPDF } = await import('jspdf');");
    expect(source).toContain("const { autoTable } = await import('jspdf-autotable');");
    expect(source).not.toMatch(/default:\s*(jsPDF|autoTable)/);
  });

  it('rapport de chantier : logo chargé en image avant addImage', () => {
    const source = readFileSync(FICHIERS[0], 'utf8');
    expect(source).toContain('await chargerImage(branding.logo_url');
    expect(source).not.toContain('addImage(branding.logo_url');
  });
});
