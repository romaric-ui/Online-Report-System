import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requete, contexte, sessionMembre, sessionAdmin, lire } from '../helpers/api.js';
import { reinitialiser, fauxChantierRepo } from '../helpers/chantiers.js';
import { jourDecale, jourLocal } from '../../lib/dates.js';

// Rapports de chantier (table RapportChantier) : rédigés par les rôles 1, 2, 3, validés par les chefs
// affectés et l'admin de l'entreprise, jamais par leur auteur ni par l'admin de la plateforme.
// Par défaut (helpers/chantiers.js), le compte 10 est affecté au chantier 5.

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const repos = vi.hoisted(() => ({}));
const emails = vi.hoisted(() => ({ sendRapportAValiderEmail: vi.fn(), sendReportDecisionEmail: vi.fn() }));
vi.mock('next-auth', () => auth);
vi.mock('../../lib/journal-securite.js', () => ({ journaliser: vi.fn() }));
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/email-service.js', () => emails);
vi.mock('../../lib/repositories/chantier.repository.js', async () => {
  const { fauxChantierRepo } = await import('../helpers/chantiers.js');
  repos.chantierRepo = fauxChantierRepo();
  return { chantierRepo: repos.chantierRepo };
});

const apercu = await import('../../src/app/api/chantiers/[id]/rapports/apercu/route.js');
const liste = await import('../../src/app/api/chantiers/[id]/rapports/route.js');
const unRapport = await import('../../src/app/api/chantiers/[id]/rapports/[rapportId]/route.js');
const { lireSections, contenuPourRole, lirePeriode } = await import('../../lib/rapport-chantier.js');

const DEBUT = jourDecale(-7);
const FIN = jourLocal();
const CONTENU = { sections: ['journal', 'budget'], journal: [], budget: { budget_prevu: 1000 } };

// Rapports enregistrés : 1 en attente (auteur 23, conducteur), 2 validé, 3 sur le chantier 6 (autre entreprise),
// 4 en attente rédigé par le compte 10
let RAPPORTS;
const membreParDefaut = fauxChantierRepo().raw.getMockImplementation();

beforeEach(() => {
  auth.getServerSession.mockReset();
  emails.sendRapportAValiderEmail.mockReset().mockResolvedValue({ success: true });
  emails.sendReportDecisionEmail.mockReset().mockResolvedValue({ success: true });
  RAPPORTS = {
    1: { id_rapport_chantier: 1, id_chantier: 5, id_auteur: 23, statut: 'en_attente', auteur_email: 'auteur@exemple.com' },
    2: { id_rapport_chantier: 2, id_chantier: 5, id_auteur: 23, statut: 'valide', auteur_email: 'auteur@exemple.com' },
    3: { id_rapport_chantier: 3, id_chantier: 6, id_auteur: 40, statut: 'en_attente', auteur_email: 'autre@exemple.com' },
    4: { id_rapport_chantier: 4, id_chantier: 5, id_auteur: 10, statut: 'en_attente', auteur_email: 'moi@exemple.com' },
  };
  for (const r of Object.values(RAPPORTS)) {
    Object.assign(r, { date_debut: DEBUT, date_fin: FIN, sections: '["journal","budget"]', contenu: JSON.stringify(CONTENU) });
  }
  reinitialiser(repos.chantierRepo);
  repos.chantierRepo.raw.mockImplementation(async (sql, params) => {
    if (sql.includes('WHERE r.id_rapport_chantier = ? AND r.id_chantier = ?')) {
      const r = RAPPORTS[params[0]];
      return r && r.id_chantier === params[1] ? [{ ...r }] : [];
    }
    if (sql.includes('UPDATE RapportChantier')) {
      const r = RAPPORTS[params[3]];
      if (!r || r.id_chantier !== params[4] || r.statut !== 'en_attente') return { affectedRows: 0 };
      Object.assign(r, { statut: params[0], commentaire: params[1], id_validateur: params[2] });
      return { affectedRows: 1 };
    }
    if (sql.includes('INSERT INTO RapportChantier')) return { insertId: 99, affectedRows: 1 };
    if (sql.includes('DELETE FROM RapportChantier')) return { affectedRows: 1 };
    if (sql.includes('FROM RapportChantier r')) return Object.values(RAPPORTS).filter((r) => r.id_chantier === params[0]);
    if (sql.includes('FROM Utilisateur u')) return [{ email: 'chef@exemple.com', prenom: 'Chef', nom: 'Affecté' }];
    return membreParDefaut(sql, params);
  });
});

const connecte = (role, id = 10, entreprise = 1) => auth.getServerSession.mockResolvedValue(sessionMembre(role, entreprise, id));
const ctx = (id = '5', rapportId) => contexte(rapportId === undefined ? { id } : { id, rapportId });
const urlApercu = (debut = DEBUT, fin = FIN, extra = '') => `http://localhost/api/chantiers/5/rapports/apercu?dateDebut=${debut}&dateFin=${fin}${extra}`;
const voirApercu = (url = urlApercu(), id = '5') => apercu.GET(requete('GET', { url }), ctx(id));
const soumettre = (corps = { date_debut: DEBUT, date_fin: FIN }, id = '5') => liste.POST(requete('POST', { corps }), ctx(id));
const decider = (rapportId, corps, id = '5') => unRapport.PUT(requete('PUT', { corps }), ctx(id, String(rapportId)));
const requetes = (motif) => repos.chantierRepo.raw.mock.calls.filter(([sql]) => sql.includes(motif));

describe('règles du rapport (lib/rapport-chantier)', () => {
  it('période : jour inexistant, début après la fin, début futur ou plus de 366 jours refusés', () => {
    expect(() => lirePeriode('2026-02-30', '2026-03-02')).toThrow('Période invalide');
    expect(() => lirePeriode(FIN, DEBUT)).toThrow('précéder');
    expect(() => lirePeriode(jourDecale(1), jourDecale(2))).toThrow('après aujourd');
    expect(() => lirePeriode(jourDecale(-400), FIN)).toThrow('366');
    expect(lirePeriode(DEBUT, FIN)).toEqual({ dateDebut: DEBUT, dateFin: FIN });
  });

  it('sections : inconnues ignorées, aucune refusée, budget retiré sans suivreBudget', () => {
    expect(lireSections({ journal: true, pirate: true }, 3)).toEqual(['journal']);
    expect(() => lireSections({ pirate: true }, 3)).toThrow('au moins une section');
    expect(lireSections(null, 4)).not.toContain('budget');
    expect(lireSections(null, 3)).toContain('budget');
  });

  it('contenu figé : le budget n’est jamais rendu à un rôle sans suivreBudget', () => {
    expect(contenuPourRole(JSON.stringify(CONTENU), 4)).toEqual({ sections: ['journal'], journal: [] });
    expect(contenuPourRole(CONTENU, 3).budget).toEqual({ budget_prevu: 1000 });
  });
});

describe('GET /api/chantiers/[id]/rapports/apercu', () => {
  it('401 sans session', async () => {
    auth.getServerSession.mockResolvedValue(null);
    expect((await lire(await voirApercu())).statut).toBe(401);
  });

  it('l’admin de la plateforme n’a pas accès aux rapports des chantiers', async () => {
    auth.getServerSession.mockResolvedValue(sessionAdmin());
    expect([401, 403]).toContain((await lire(await voirApercu())).statut);
  });

  it('403 pour l’ouvrier, un chantier d’une autre entreprise ou un chef non affecté', async () => {
    connecte(4);
    expect((await lire(await voirApercu())).statut).toBe(403);
    connecte(3);
    expect((await lire(await voirApercu(urlApercu(), '6'))).statut).toBe(403);
    connecte(2, 11);
    expect((await lire(await voirApercu())).statut).toBe(403);
  });

  it('400 pour une période invalide', async () => {
    connecte(3);
    expect((await lire(await voirApercu(urlApercu('2026-02-30', FIN)))).statut).toBe(400);
    expect((await lire(await voirApercu(urlApercu(FIN, DEBUT)))).statut).toBe(400);
  });

  it('conducteur : aperçu des sections demandées, sur la période, sans rien enregistrer', async () => {
    connecte(3);
    const { statut, corps } = await lire(await voirApercu(urlApercu(DEBUT, FIN, '&sections=journal,pirate')));
    expect(statut).toBe(200);
    expect(corps.data.sections).toEqual(['journal']);
    expect(corps.data.periode).toEqual({ date_debut: DEBUT, date_fin: FIN });
    expect(requetes('FROM JournalChantier')[0][1]).toEqual([5, DEBUT, FIN]);
    expect(requetes('FROM Depense')).toHaveLength(0);
    expect(requetes('INSERT')).toHaveLength(0);
  });
});

describe('POST /api/chantiers/[id]/rapports (soumission)', () => {
  it('403 pour l’ouvrier et pour un chef non affecté', async () => {
    connecte(4);
    expect((await lire(await soumettre())).statut).toBe(403);
    connecte(2, 11);
    expect((await lire(await soumettre())).statut).toBe(403);
    expect(requetes('INSERT')).toHaveLength(0);
  });

  it('le contenu enregistré est relu par le serveur, jamais pris dans la requête', async () => {
    connecte(3, 23);
    const { statut, corps } = await lire(await soumettre({ date_debut: DEBUT, date_fin: FIN, contenu: { faux: true }, statut: 'valide' }));
    expect(statut).toBe(201);
    expect(corps.data.id_rapport_chantier).toBe(99);
    const [sql, params] = requetes('INSERT INTO RapportChantier')[0];
    expect(params.slice(0, 4)).toEqual([5, 23, DEBUT, FIN]);
    expect(params.slice(6)).toEqual(['en_attente', null]);
    expect(sql).toMatch(/NULL\)$/);
    const contenu = JSON.parse(params[5]);
    expect(contenu.faux).toBeUndefined();
    expect(contenu.periode).toEqual({ date_debut: DEBUT, date_fin: FIN });
  });

  it('prévient les validateurs (admins, chefs affectés), sans l’auteur', async () => {
    connecte(3, 23);
    const { corps } = await lire(await soumettre());
    const [, params] = requetes('FROM Utilisateur u')[0];
    expect(params).toEqual([1, 23, [1, 2], [2, 4], 5]);
    expect(emails.sendRapportAValiderEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'chef@exemple.com', chemin: '/chantiers/5/rapport-auto',
    }));
    expect(corps.data).toMatchObject({ valideurs: 1, valideurs_prevenus: 1, statut: 'en_attente' });
  });

  it('chef de chantier : son rapport attend aussi une validation', async () => {
    connecte(2, 10);
    const { statut, corps } = await lire(await soumettre());
    expect(statut).toBe(201);
    expect(corps.data.statut).toBe('en_attente');
    expect(requetes('INSERT INTO RapportChantier')[0][1].slice(6)).toEqual(['en_attente', null]);
  });

  it('administrateur : son rapport est validé dès la soumission, par lui, sans email', async () => {
    connecte(1, 30);
    const { statut, corps } = await lire(await soumettre());
    expect(statut).toBe(201);
    expect(corps.data).toMatchObject({ statut: 'valide', valideurs: 0, valideurs_prevenus: 0 });
    const [sql, params] = requetes('INSERT INTO RapportChantier')[0];
    expect(params.slice(6)).toEqual(['valide', 30]);
    expect(sql).toMatch(/NOW\(\)\)$/);
    expect(requetes('FROM Utilisateur u')).toHaveLength(0);
    expect(emails.sendRapportAValiderEmail).not.toHaveBeenCalled();
  });
});

describe('GET /api/chantiers/[id]/rapports et /rapports/[rapportId]', () => {
  it('liste du chantier : 403 pour l’ouvrier, 200 pour le conducteur', async () => {
    connecte(4);
    expect((await lire(await liste.GET(requete('GET'), ctx()))).statut).toBe(403);
    connecte(3);
    const { statut, corps } = await lire(await liste.GET(requete('GET'), ctx()));
    expect(statut).toBe(200);
    expect(corps.data.map((r) => r.id_rapport_chantier)).toEqual([1, 2, 4]);
  });

  it('un rapport d’un autre chantier est introuvable depuis ce chantier (404)', async () => {
    connecte(3);
    expect((await lire(await unRapport.GET(requete('GET'), ctx('5', '3')))).statut).toBe(404);
  });

  it('lecture : contenu figé, sans l’email de l’auteur', async () => {
    connecte(3);
    const { statut, corps } = await lire(await unRapport.GET(requete('GET'), ctx('5', '1')));
    expect(statut).toBe(200);
    expect(corps.data.contenu).toEqual(CONTENU);
    expect(corps.data.auteur_email).toBeUndefined();
  });
});

describe('PUT /api/chantiers/[id]/rapports/[rapportId] (validation)', () => {
  it('chef affecté : valide, l’auteur est prévenu', async () => {
    connecte(2, 10);
    const { statut, corps } = await lire(await decider(1, { statut: 'valide' }));
    expect(statut).toBe(200);
    expect(RAPPORTS[1]).toMatchObject({ statut: 'valide', id_validateur: 10 });
    expect(emails.sendReportDecisionEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'auteur@exemple.com', valide: true, chemin: '/chantiers/5/rapport-auto',
    }));
    expect(corps.data.emailEnvoye).toBe(true);
  });

  it('admin de l’entreprise : rejette avec un motif', async () => {
    connecte(1, 50);
    expect((await lire(await decider(1, { statut: 'rejete', commentaire: 'Journal incomplet' }))).statut).toBe(200);
    expect(RAPPORTS[1]).toMatchObject({ statut: 'rejete', commentaire: 'Journal incomplet' });
  });

  it('403 pour le conducteur, un chef non affecté ou l’admin de la plateforme', async () => {
    connecte(3, 30);
    expect((await lire(await decider(1, { statut: 'valide' }))).statut).toBe(403);
    connecte(2, 11);
    expect((await lire(await decider(1, { statut: 'valide' }))).statut).toBe(403);
    auth.getServerSession.mockResolvedValue(sessionAdmin());
    expect([401, 403]).toContain((await lire(await decider(1, { statut: 'valide' }))).statut);
    expect(RAPPORTS[1].statut).toBe('en_attente');
  });

  it('403 pour l’auteur sur son propre rapport, même chef ou admin', async () => {
    connecte(2, 10);
    expect((await lire(await decider(4, { statut: 'valide' }))).statut).toBe(403);
    expect(requetes('UPDATE RapportChantier')).toHaveLength(0);
  });

  it('400 : décision hors ENUM, « en_attente », rejet sans motif ou commentaire trop long', async () => {
    connecte(1, 50);
    for (const corps of [
      { statut: 'approuve' }, { statut: 'en_attente' }, { statut: 'rejete', commentaire: '  ' },
      { statut: 'valide', commentaire: 'x'.repeat(2001) },
    ]) {
      expect((await lire(await decider(1, corps))).statut).toBe(400);
    }
    expect(RAPPORTS[1].statut).toBe('en_attente');
  });

  it('404 pour le rapport d’un autre chantier, 409 pour un rapport déjà traité', async () => {
    connecte(1, 50);
    expect((await lire(await decider(3, { statut: 'valide' }))).statut).toBe(404);
    expect((await lire(await decider(2, { statut: 'rejete', commentaire: 'Trop tard' }))).statut).toBe(409);
    expect(RAPPORTS[2].statut).toBe('valide');
  });
});

describe('DELETE /api/chantiers/[id]/rapports/[rapportId]', () => {
  const supprimer = (rapportId) => unRapport.DELETE(requete('DELETE'), ctx('5', String(rapportId)));

  it('l’auteur supprime son rapport en attente', async () => {
    connecte(2, 10);
    expect((await lire(await supprimer(4))).statut).toBe(200);
    expect(requetes('DELETE FROM RapportChantier')[0][1]).toEqual([4, 5]);
  });

  it('403 pour un autre que l’auteur, 409 pour un rapport validé', async () => {
    connecte(1, 50);
    expect((await lire(await supprimer(1))).statut).toBe(403);
    connecte(3, 23);
    expect((await lire(await supprimer(2))).statut).toBe(409);
    expect(requetes('DELETE FROM RapportChantier')).toHaveLength(0);
  });
});
