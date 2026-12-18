import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requete, contexte, sessionMembre, lire } from '../helpers/api.js';
import { reinitialiser, MEMBRES } from '../helpers/chantiers.js';
import { NotFoundError } from '../../lib/errors/index.js';

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const repos = vi.hoisted(() => ({}));
vi.mock('next-auth', () => auth);
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/repositories/chantier.repository.js', async () => {
  const { fauxChantierRepo } = await import('../helpers/chantiers.js');
  repos.chantierRepo = { ...fauxChantierRepo(), raw: vi.fn() };
  return { chantierRepo: repos.chantierRepo };
});
// Ouvrier / matériel 1 : entreprise 1 ; 2 : entreprise 2
const parEntreprise = async (id) => {
  if (![1, 2].includes(id)) throw new NotFoundError('introuvable');
  return { id_entreprise: id, nom: 'Hounkpè', taux_horaire: 2500 };
};
vi.mock('../../lib/repositories/ouvrier.repository.js', () => {
  repos.ouvrierRepo = { findById: vi.fn(), findByEntreprise: vi.fn(), update: vi.fn(), create: vi.fn(), delete: vi.fn() };
  return { ouvrierRepo: repos.ouvrierRepo };
});
vi.mock('../../lib/repositories/materiel.repository.js', () => {
  repos.materielRepo = { findById: vi.fn(), update: vi.fn(), create: vi.fn(), delete: vi.fn() };
  return { materielRepo: repos.materielRepo };
});
vi.mock('../../lib/export-service.js', () => {
  repos.exporter = vi.fn(async () => ({ workbook: { xlsx: { writeBuffer: async () => Buffer.from('xlsx') } }, chantierNom: 'Villa' }));
  return { generateChantierExport: repos.exporter, AVAILABLE_MODULES: ['taches', 'pointage', 'budget', 'materiel', 'hse', 'journal', 'equipe'] };
});

const ouvriers = await import('../../src/app/api/ouvriers/route.js');
const ouvrier = await import('../../src/app/api/ouvriers/[id]/route.js');
const materiels = await import('../../src/app/api/materiel/route.js');
const materiel = await import('../../src/app/api/materiel/[id]/route.js');
const exporter = await import('../../src/app/api/export/route.js');
const tableau = await import('../../src/app/api/dashboard-projet/route.js');
const hebdo = await import('../../src/app/api/dashboard-projet/rapport-hebdo/route.js');

beforeEach(() => {
  auth.getServerSession.mockReset();
  reinitialiser(repos.chantierRepo);
  for (const f of [...Object.values(repos.ouvrierRepo), ...Object.values(repos.materielRepo)]) f.mockReset();
  repos.ouvrierRepo.findById.mockImplementation(parEntreprise);
  repos.ouvrierRepo.findByEntreprise.mockResolvedValue([{ id_ouvrier: 1, nom: 'Hounkpè', taux_horaire: 2500 }]);
  repos.materielRepo.findById.mockImplementation(parEntreprise);
  repos.materielRepo.create.mockResolvedValue({ id_materiel: 3 });
  repos.exporter.mockClear();
  // Tableau de bord : une réponse par requête, selon son SQL
  repos.chantierRepo.raw.mockReset().mockImplementation(async (sql, params = []) => {
    if (sql.includes('FROM ChantierMembre WHERE id_chantier = ? AND id_utilisateur = ?')) {
      return MEMBRES.has(`${params[0]}:${params[1]}`) ? [{ 1: 1 }] : [];
    }
    if (sql.includes('AS budget_depense')) return [{ budget_prevu: 1000000, budget_depense: 400000 }];
    if (sql.includes('j.dernier_journal_date')) return [{ id_chantier: 5, nom: 'Villa', budget_prevu: 1000000, total_depense: 950000 }];
    if (sql.includes('HAVING pct')) return [{ id_chantier: 5, nom: 'Villa', pct: 95 }];
    if (sql.includes("d.statut = 'en_attente'")) return [{ nb: 2, montant_total: 30000 }];
    if (sql.includes("DATE_FORMAT(d.date_depense, '%Y-%m') AS mois")) return [{ mois: '2026-10', total: 400000 }];
    return [];
  });
});

const connecte = (role) => auth.getServerSession.mockResolvedValue(sessionMembre(role, 1));
const ctx = (id) => contexte({ id: String(id) });

describe('Ouvriers', () => {
  it('taux horaire masqué pour l’ouvrier, visible pour le conducteur', async () => {
    connecte(4);
    const liste = await lire(await ouvriers.GET(requete('GET')));
    expect(liste.corps.data[0]).not.toHaveProperty('taux_horaire');
    const fiche = await lire(await ouvrier.GET(requete('GET'), ctx(1)));
    expect(fiche.corps.data).not.toHaveProperty('taux_horaire');
    connecte(3);
    expect((await lire(await ouvriers.GET(requete('GET')))).corps.data[0].taux_horaire).toBe(2500);
  });

  it('modification : 400 pour un statut hors ENUM ou un nom vidé', async () => {
    connecte(1);
    expect((await lire(await ouvrier.PUT(requete('PUT', { corps: { statut: 'licencie' } }), ctx(1)))).statut).toBe(400);
    expect((await lire(await ouvrier.PUT(requete('PUT', { corps: { nom: '' } }), ctx(1)))).statut).toBe(400);
    expect(repos.ouvrierRepo.update).not.toHaveBeenCalled();
  });

  it('modification : photo_url n’est plus modifiable, 403 pour l’ouvrier d’une autre entreprise', async () => {
    connecte(1);
    await ouvrier.PUT(requete('PUT', { corps: { statut: 'en_conge', photo_url: 'https://pirate.example/x.png' } }), ctx(1));
    expect(repos.ouvrierRepo.update).toHaveBeenCalledWith(1, { statut: 'en_conge' });
    expect((await lire(await ouvrier.PUT(requete('PUT', { corps: { statut: 'actif' } }), ctx(2)))).statut).toBe(403);
  });

  it('suppression : 409 pour un ouvrier pointé (refus de la base), 200 sinon', async () => {
    connecte(1);
    repos.ouvrierRepo.delete.mockRejectedValueOnce(Object.assign(new Error('fk'), { code: 'ER_ROW_IS_REFERENCED_2' }));
    const refus = await lire(await ouvrier.DELETE(requete('DELETE'), ctx(1)));
    expect(refus.statut).toBe(409);
    expect(refus.corps.error).toMatchObject({ code: 'OUVRIER_POINTE', message: expect.stringContaining('inactif') });
    expect((await lire(await ouvrier.DELETE(requete('DELETE'), ctx(1)))).statut).toBe(200);
  });
});

describe('Matériel', () => {
  it('ajout : 400 pour une catégorie ou un état hors ENUM, 201 sinon', async () => {
    connecte(1);
    const ajouter = (corps) => materiels.POST(requete('POST', { corps }));
    expect((await lire(await ajouter({ nom: 'Bétonnière', categorie: 'machine' }))).statut).toBe(400);
    expect((await lire(await ajouter({ nom: 'Bétonnière', categorie: 'engin', etat: 'casse' }))).statut).toBe(400);
    expect((await lire(await ajouter({ nom: 'Bétonnière', categorie: 'engin', etat: 'a_reparer' }))).statut).toBe(201);
  });

  it('modification : 400 pour un état hors ENUM, 403 pour le chef de chantier', async () => {
    connecte(1);
    expect((await lire(await materiel.PUT(requete('PUT', { corps: { etat: 'perdu' } }), ctx(1)))).statut).toBe(400);
    connecte(2);
    expect((await lire(await materiel.PUT(requete('PUT', { corps: { etat: 'bon' } }), ctx(1)))).statut).toBe(403);
    expect(repos.materielRepo.update).not.toHaveBeenCalled();
  });

  it('suppression : 409 pour un matériel déjà sorti (refus de la base)', async () => {
    connecte(1);
    repos.materielRepo.delete.mockRejectedValueOnce(Object.assign(new Error('fk'), { code: 'ER_ROW_IS_REFERENCED_2' }));
    const refus = await lire(await materiel.DELETE(requete('DELETE'), ctx(1)));
    expect(refus.statut).toBe(409);
    expect(refus.corps.error).toMatchObject({ code: 'MATERIEL_SORTI', message: expect.stringContaining('hors service') });
  });
});

describe('Export', () => {
  const exporte = (modules, chantier = 5) => exporter.GET(requete('GET', { url: `http://localhost/api/export?chantier_id=${chantier}&modules=${modules}` }));

  it('ouvrier : budget, équipe (taux horaires) et pointage refusés, tâches autorisées', async () => {
    connecte(4);
    for (const m of ['budget', 'equipe', 'pointage', 'taches,budget']) {
      expect((await lire(await exporte(m))).statut).toBe(403);
    }
    expect(repos.exporter).not.toHaveBeenCalled();
    expect((await exporte('taches,hse')).status).toBe(200);
  });

  it('conducteur : budget autorisé ; chantier d’une autre entreprise introuvable', async () => {
    connecte(3);
    expect((await exporte('budget,equipe,pointage')).status).toBe(200);
    expect(repos.exporter).toHaveBeenCalledWith(expect.objectContaining({ chantierId: 5, modules: ['budget', 'equipe', 'pointage'] }));
    expect((await lire(await exporte('taches', 6))).statut).toBe(404);
  });
});

describe('Tableau de bord', () => {
  it('ouvrier : ni budget, ni dépenses, ni alertes de budget', async () => {
    connecte(4);
    const { corps } = await lire(await tableau.GET(requete('GET')));
    expect(corps.data.kpis.budget_total_prevu).toBeNull();
    expect(corps.data.kpis.budget_total_depense).toBeNull();
    expect(corps.data.chantiers[0]).not.toHaveProperty('budget_prevu');
    expect(corps.data.chantiers[0]).not.toHaveProperty('total_depense');
    expect(corps.data.budget_par_mois).toEqual([]);
    expect(corps.data.alertes.map((a) => a.type)).not.toContain('budget');
    expect(corps.data.alertes.map((a) => a.type)).not.toContain('depense');
  });

  it('conducteur : budget complet', async () => {
    connecte(3);
    const { corps } = await lire(await tableau.GET(requete('GET')));
    expect(corps.data.kpis.budget_total_depense).toBe(400000);
    expect(corps.data.chantiers[0].total_depense).toBe(950000);
    expect(corps.data.budget_par_mois).toHaveLength(1);
    expect(corps.data.alertes.map((a) => a.type)).toEqual(expect.arrayContaining(['budget', 'depense']));
  });

  it('rappel : journal du jour à remplir pour un chantier en cours, dimanche compris, pas pour l’ouvrier', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const parDefaut = repos.chantierRepo.raw.getMockImplementation();
      repos.chantierRepo.raw.mockImplementation(async (sql, params) => (sql.includes('j.dernier_journal_date') ? [
        { id_chantier: 5, numero: 2, nom: 'Villa', statut: 'en_cours', dernier_journal_date: new Date('2026-12-08T00:00:00') },
        { id_chantier: 7, numero: 3, nom: 'Entrepôt', statut: 'en_cours', dernier_journal_date: new Date('2026-12-09T00:00:00') },
        { id_chantier: 8, numero: 4, nom: 'Clinique', statut: 'planifie', dernier_journal_date: null },
      ] : parDefaut(sql, params)));
      const rappels = async () => (await lire(await tableau.GET(requete('GET')))).corps.data.alertes.filter((a) => a.type === 'journal');

      vi.setSystemTime(new Date('2026-12-09T10:00:00'));
      connecte(3);
      // Lien vers l'adresse du chantier (son numéro dans l'entreprise), pas son identifiant interne
      expect(await rappels()).toEqual([expect.objectContaining({ lien: '/chantiers/2/journal', id: 'journal-5' })]);
      connecte(4);
      expect(await rappels()).toEqual([]);
      vi.setSystemTime(new Date('2026-12-13T10:00:00'));
      connecte(3);
      expect((await rappels()).map((a) => a.id)).toEqual(['journal-5', 'journal-7']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('taux de présence : un ouvrier en retard compte comme présent', async () => {
    const parDefaut = repos.chantierRepo.raw.getMockImplementation();
    repos.chantierRepo.raw.mockImplementation(async (sql, params) => {
      if (sql.includes('AS nb_presents')) return sql.includes("IN ('present', 'retard')") ? [{ nb_presents: 2 }] : [{ nb_presents: 1 }];
      if (sql.includes('COUNT(DISTINCT a.id_ouvrier) AS nb')) return [{ nb: 4 }];
      return parDefaut(sql, params);
    });
    connecte(1);
    const { corps } = await lire(await tableau.GET(requete('GET')));
    expect(corps.data.kpis.ouvriers_pointes_aujourdhui).toBe(2);
    expect(corps.data.kpis.taux_presence).toBe(50);
  });

  it('rapport hebdo : 403 pour l’ouvrier, 200 pour le conducteur', async () => {
    connecte(4);
    expect((await lire(await hebdo.GET(requete('GET')))).statut).toBe(403);
    connecte(3);
    expect((await lire(await hebdo.GET(requete('GET')))).statut).toBe(200);
  });
});
