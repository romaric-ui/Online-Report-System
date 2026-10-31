import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requete, contexte, sessionMembre, lire } from '../helpers/api.js';
import { reinitialiser } from '../helpers/chantiers.js';

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const repos = vi.hoisted(() => ({}));
const stockage = vi.hoisted(() => ({ lireFichier: vi.fn() }));
vi.mock('next-auth', () => auth);
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/repositories/chantier.repository.js', async () => {
  const { fauxChantierRepo } = await import('../helpers/chantiers.js');
  repos.chantierRepo = fauxChantierRepo();
  return { chantierRepo: repos.chantierRepo };
});
vi.mock('../../lib/repositories/document.repository.js', () => {
  repos.documentRepo = { findOneBy: vi.fn() };
  return { documentRepo: repos.documentRepo };
});
vi.mock('../../lib/fichiers.js', () => stockage);

const { GET } = await import('../../src/app/api/fichiers/[...chemin]/route.js');

const ouvrir = (...chemin) => GET(requete('GET'), contexte({ chemin }));

beforeEach(() => {
  auth.getServerSession.mockReset().mockResolvedValue(sessionMembre(4, 1));
  reinitialiser(repos.chantierRepo);
  repos.documentRepo.findOneBy.mockReset().mockResolvedValue({ nom_original: 'Plan RDC.pdf' });
  stockage.lireFichier.mockReset().mockResolvedValue({ contenu: 'PDF', entetes: { 'Content-Type': 'application/pdf' } });
});

describe('GET /api/fichiers/[...chemin]', () => {
  it('sert un fichier du chantier de l’entreprise, même à un ouvrier', async () => {
    const { statut, corps } = await lire(await ouvrir('chantiers', '5', 'photos', 'a.jpg'));
    expect(statut).toBe(200);
    expect(corps).toBe('PDF');
    expect(stockage.lireFichier).toHaveBeenCalledWith(['chantiers', '5', 'photos', 'a.jpg'], { nomTelechargement: undefined });
  });

  it('401 sans session', async () => {
    auth.getServerSession.mockResolvedValue(null);
    expect((await lire(await ouvrir('chantiers', '5', 'photos', 'a.jpg'))).statut).toBe(401);
    expect(stockage.lireFichier).not.toHaveBeenCalled();
  });

  it('404 (et non 403) pour le chantier d’une autre entreprise : rien n’est révélé', async () => {
    expect((await lire(await ouvrir('chantiers', '6', 'photos', 'a.jpg'))).statut).toBe(404);
    expect(stockage.lireFichier).not.toHaveBeenCalled();
  });

  it('404 hors de chantiers/<id>/…', async () => {
    for (const chemin of [
      ['avatars', 'x.jpg'],
      ['chantiers', '5'],
      ['chantiers', '05', 'photos', 'a.jpg'],
      ['chantiers', '5abc', 'photos', 'a.jpg'],
      ['chantiers', 'x', 'photos', 'a.jpg'],
    ]) {
      expect((await lire(await ouvrir(...chemin))).statut, chemin.join('/')).toBe(404);
    }
    expect(stockage.lireFichier).not.toHaveBeenCalled();
  });

  it('document : propose le nom d’origine, cherché sur ce chantier', async () => {
    await ouvrir('chantiers', '5', 'documents', 'f.pdf');
    expect(repos.documentRepo.findOneBy).toHaveBeenCalledWith(
      'id_chantier = ? AND chemin_fichier = ?', [5, '/uploads/chantiers/5/documents/f.pdf']
    );
    expect(stockage.lireFichier.mock.calls[0][1]).toEqual({ nomTelechargement: 'Plan RDC.pdf' });
  });
});
