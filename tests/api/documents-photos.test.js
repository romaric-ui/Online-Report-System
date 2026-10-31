import { describe, it, expect, vi, beforeEach } from 'vitest';
import { contexte, sessionMembre, lire } from '../helpers/api.js';
import { reinitialiser } from '../helpers/chantiers.js';
import { NotFoundError } from '../../lib/errors/index.js';

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const repos = vi.hoisted(() => ({}));
const fichiers = vi.hoisted(() => ({ enregistrerFichier: vi.fn(), supprimerFichier: vi.fn() }));
vi.mock('next-auth', () => auth);
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/repositories/chantier.repository.js', async () => {
  const { fauxChantierRepo } = await import('../helpers/chantiers.js');
  repos.chantierRepo = fauxChantierRepo();
  return { chantierRepo: repos.chantierRepo };
});
// Seule l'écriture sur disque est simulée : extensionImage et nomUnique restent les vraies
vi.mock('../../lib/fichiers.js', async (original) => ({ ...(await original()), ...fichiers }));
vi.mock('../../lib/repositories/document.repository.js', () => {
  repos.documentRepo = { findById: vi.fn(), create: vi.fn(), delete: vi.fn(), findByChantier: vi.fn(), countByCategorie: vi.fn() };
  return { documentRepo: repos.documentRepo };
});
vi.mock('../../lib/repositories/base.repository.js', () => ({
  BaseRepository: class {
    constructor() {
      repos.photoRepo ??= { raw: vi.fn(), create: vi.fn() };
      return repos.photoRepo;
    }
  },
}));

const documents = await import('../../src/app/api/chantiers/[id]/documents/route.js');
const photos = await import('../../src/app/api/chantiers/[id]/photos/route.js');

beforeEach(() => {
  auth.getServerSession.mockReset();
  reinitialiser(repos.chantierRepo);
  fichiers.enregistrerFichier.mockReset().mockResolvedValue('/uploads/chantiers/5/x');
  fichiers.supprimerFichier.mockReset();
  repos.documentRepo.create.mockReset().mockResolvedValue({ id_document: 80 });
  repos.documentRepo.delete.mockReset();
  // Document 1 sur le chantier 5, document 2 sur le chantier 6
  repos.documentRepo.findById.mockReset().mockImplementation(async (id) => {
    if (id === 1) return { id_chantier: 5, chemin_fichier: '/uploads/chantiers/5/documents/a.pdf' };
    if (id === 2) return { id_chantier: 6, chemin_fichier: '/uploads/chantiers/6/documents/b.pdf' };
    throw new NotFoundError('introuvable');
  });
  repos.photoRepo.create.mockReset().mockResolvedValue({ id_photo: 90 });
  // Journal 3 sur le chantier 5 uniquement
  repos.photoRepo.raw.mockReset().mockImplementation(async (sql, [idJournal, c]) => (
    sql.includes('JournalChantier') && idJournal === 3 && c === 5 ? [{ 1: 1 }] : []
  ));
});

const connecte = (role) => auth.getServerSession.mockResolvedValue(sessionMembre(role, 1));
const ctx = (id = '5') => contexte({ id });
const formulaire = (champs) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(champs)) fd.append(k, v);
  return new Request('http://localhost/x', { method: 'POST', body: fd });
};

describe('Documents', () => {
  const envoyer = (nom, type, id) => documents.POST(
    formulaire({ file: new File(['contenu'], nom, { type }), categorie: 'plan' }), ctx(id),
  );

  it('201 pour un PDF typé PDF, rangé hors de public/', async () => {
    connecte(2);
    expect((await lire(await envoyer('plan.pdf', 'application/pdf'))).statut).toBe(201);
    expect(fichiers.enregistrerFichier).toHaveBeenCalledWith(['chantiers', 5, 'documents'], expect.stringMatching(/\.pdf$/), expect.any(Buffer));
  });

  it('400 quand le type ne correspond pas à l’extension', async () => {
    connecte(1);
    expect((await lire(await envoyer('plan.pdf', 'text/html'))).statut).toBe(400);
    expect((await lire(await envoyer('photo.png', 'application/pdf'))).statut).toBe(400);
    // Une image sans type déclaré n'est pas crédible
    expect((await lire(await envoyer('photo.png', ''))).statut).toBe(400);
    expect(fichiers.enregistrerFichier).not.toHaveBeenCalled();
  });

  it('type générique toléré pour un DWG, extension inconnue refusée', async () => {
    connecte(1);
    expect((await lire(await envoyer('plan.dwg', 'application/octet-stream'))).statut).toBe(201);
    expect((await lire(await envoyer('page.html', 'text/html'))).statut).toBe(400);
  });

  it('403 pour le conducteur et pour le chantier d’une autre entreprise', async () => {
    connecte(3);
    expect((await lire(await envoyer('plan.pdf', 'application/pdf'))).statut).toBe(403);
    connecte(1);
    expect((await lire(await envoyer('plan.pdf', 'application/pdf', '6'))).statut).toBe(403);
  });

  it('suppression : 403 pour le document d’un autre chantier, fichier conservé', async () => {
    connecte(1);
    const supprimer = (id) => documents.DELETE(new Request(`http://localhost/x?id_document=${id}`, { method: 'DELETE' }), ctx());
    expect((await lire(await supprimer(2))).statut).toBe(403);
    expect(fichiers.supprimerFichier).not.toHaveBeenCalled();
    expect((await lire(await supprimer(1))).statut).toBe(200);
    expect(fichiers.supprimerFichier).toHaveBeenCalledWith('/uploads/chantiers/5/documents/a.pdf');
  });
});

describe('Photos', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgo=';
  const envoyer = (corps) => photos.POST(new Request('http://localhost/x', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps),
  }), ctx());

  it('201 en base64, extension tirée du type MIME', async () => {
    connecte(2);
    expect((await lire(await envoyer({ base64Image: PNG, type_photo: 'pendant' }))).statut).toBe(201);
    expect(fichiers.enregistrerFichier).toHaveBeenCalledWith(['chantiers', 5], expect.stringMatching(/\.png$/), expect.any(Buffer));
  });

  it('400 pour un SVG, un type de photo hors ENUM ou un journal d’un autre chantier', async () => {
    connecte(1);
    expect((await lire(await envoyer({ base64Image: 'data:image/svg+xml;base64,PHN2Zz4=' }))).statut).toBe(400);
    expect((await lire(await envoyer({ base64Image: PNG, type_photo: 'selfie' }))).statut).toBe(400);
    expect((await lire(await envoyer({ base64Image: PNG, id_journal: 4 }))).statut).toBe(400);
    expect(fichiers.enregistrerFichier).not.toHaveBeenCalled();
  });

  it('journal du chantier accepté et rattaché', async () => {
    connecte(1);
    expect((await lire(await envoyer({ base64Image: PNG, id_journal: 3 }))).statut).toBe(201);
    expect(repos.photoRepo.create).toHaveBeenCalledWith(expect.objectContaining({ id_chantier: 5, id_journal: 3, type_photo: 'general' }));
  });

  it('403 pour le conducteur', async () => {
    connecte(3);
    expect((await lire(await envoyer({ base64Image: PNG }))).statut).toBe(403);
  });
});
