import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requete, contexte, sessionMembre, sessionAdmin, lire } from '../helpers/api.js';
import { reinitialiser } from '../helpers/chantiers.js';

// Rapports d'inspection (table Rapport, formulaire ReportForm). Particulier : ses rapports, sans validation.
// Membre : rapport rattaché à un chantier de son entreprise, rédigé par les rôles 1, 2, 3, validé par un chef
// affecté ou l'admin, jamais par son auteur ; l'administration de la plateforme n'y a aucun accès.
// Par défaut (helpers/chantiers.js), le compte 10 est affecté au chantier 5 (entreprise 1).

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
vi.mock('../../lib/repositories/report.repository.js', () => {
  repos.reportRepo = {
    findDetail: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), decider: vi.fn(), raw: vi.fn(), countByUser: vi.fn(),
  };
  return { reportRepo: repos.reportRepo };
});

const liste = await import('../../src/app/api/reports/route.js');
const unRapport = await import('../../src/app/api/reports/[id]/route.js');
const decision = await import('../../src/app/api/reports/[id]/decision/route.js');
const { nettoyerFormulaire, versColonnes, versFormulaire, champsManquants } = await import('../../lib/rapport-inspection.js');

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const FORMULAIRE = {
  noAffaire: 'AFF-1', noRapport: 'R-7', proprietaire: 'M. Houngbo', maitreOuvrage: 'SCI Lagune', centreTravaux: 'Cotonou',
  adresseOuvrage: 'Fidjrossè', dateIntervention: '2026-11-20', phase: 'Fondations', phaseBadge: 'reserve',
  intervenants: ['A. Dossou', 'B. Kpade'], typeOuvrage: 'Maison', modeleMaison: 'R+1', nombreNiveaux: '2',
  conducteurTravaux: 'C. Agbo', personneRencontree: 'Le maçon', representantSgtec: 'D. Zinsou',
  objectifLimites: 'Contrôle visuel', ouvrageConcerne: 'Semelles', deroulementVisite: 'Visite sans incident',
  conclusion: 'Conforme', coverImage: PNG, coverImageWidth: 800, coverImageHeight: 600,
  investigationPoints: [{ chapitre: 'Ferraillage', moyen: 'Visuel', avis: 'Satisfaisant', commentaire: 'RAS', photo: PNG }],
  autresPoints: [{ chapitre: 'Sécurité', element: 'Garde-corps', moyen: 'Visuel', avis: 'Avec réserve', commentaire: 'Absent' }],
};

// 1 en attente (auteur 23, conducteur) et 2 validé sur le chantier 5 ; 3 sur le chantier 6 (entreprise 2) ;
// 4 en attente rédigé par le compte 10 ; 5 d'un particulier (compte 50) ; 6 rejeté (auteur 23)
let RAPPORTS;
beforeEach(() => {
  auth.getServerSession.mockReset();
  emails.sendRapportAValiderEmail.mockReset().mockResolvedValue({ success: true });
  emails.sendReportDecisionEmail.mockReset().mockResolvedValue({ success: true });
  reinitialiser(repos.chantierRepo);
  const base = { ...versColonnes(nettoyerFormulaire(FORMULAIRE), 'Villa R+2'), chantier_nom: 'Villa R+2', auteur_prenom: 'Koffi', auteur_nom: 'Agbo' };
  RAPPORTS = {
    1: { ...base, id_rapport: 1, id_entreprise: 1, id_chantier: 5, id_utilisateur: 23, statut: 'en_attente', auteur_email: 'auteur@exemple.com' },
    2: { ...base, id_rapport: 2, id_entreprise: 1, id_chantier: 5, id_utilisateur: 23, statut: 'valide' },
    3: { ...base, id_rapport: 3, id_entreprise: 2, id_chantier: 6, id_utilisateur: 40, statut: 'en_attente' },
    4: { ...base, id_rapport: 4, id_entreprise: 1, id_chantier: 5, id_utilisateur: 10, statut: 'en_attente' },
    5: { ...base, id_rapport: 5, id_entreprise: null, id_chantier: null, id_utilisateur: 50, statut: null, chantier_nom: null },
    6: { ...base, id_rapport: 6, id_entreprise: 1, id_chantier: 5, id_utilisateur: 23, statut: 'rejete', commentaire_admin: 'Photos floues' },
  };
  for (const r of Object.values(repos.reportRepo)) r.mockReset();
  repos.reportRepo.findDetail.mockImplementation(async (id) => (RAPPORTS[id] ? { ...RAPPORTS[id] } : null));
  repos.reportRepo.create.mockImplementation(async (data) => ({ id_rapport: 99, ...data }));
  repos.reportRepo.decider.mockImplementation(async (id, statut) => {
    if (RAPPORTS[id]?.statut !== 'en_attente') return 0;
    RAPPORTS[id].statut = statut;
    return 1;
  });
  repos.reportRepo.raw.mockImplementation(async (sql) => (sql.includes('abonnement_particulier') ? [{ abonnement_particulier: null }] : []));
  repos.reportRepo.countByUser.mockResolvedValue(0);
  // Valideurs du chantier
  const membre = repos.chantierRepo.raw.getMockImplementation();
  repos.chantierRepo.raw.mockImplementation(async (sql, params) => (
    sql.includes('FROM Utilisateur u') ? [{ email: 'chef@exemple.com', prenom: 'Chef', nom: 'Affecté' }] : membre(sql, params)
  ));
});

const connecte = (role, id = 10, entreprise = 1) => auth.getServerSession.mockResolvedValue(sessionMembre(role, entreprise, id));
const particulier = (id = 50) => auth.getServerSession.mockResolvedValue({ user: { id, role: 'user', entrepriseId: null } });
const ctx = (id) => contexte({ id: String(id) });
const lister = (url = 'http://localhost/api/reports') => liste.GET(requete('GET', { url }));
const creer = (corps) => liste.POST(requete('POST', { corps }));
const voir = (id) => unRapport.GET(requete('GET'), ctx(id));
const modifier = (id, corps = { formulaire: FORMULAIRE }) => unRapport.PUT(requete('PUT', { corps }), ctx(id));
const supprimer = (id) => unRapport.DELETE(requete('DELETE'), ctx(id));
const decider = (id, corps) => decision.POST(requete('POST', { corps }), ctx(id));

describe('formulaire (lib/rapport-inspection)', () => {
  it('aller-retour formulaire → colonnes → formulaire sans perdre de champ', () => {
    const f = nettoyerFormulaire(FORMULAIRE);
    const relu = versFormulaire(versColonnes(f));
    for (const [cle, valeur] of Object.entries(f)) expect(relu[cle], cle).toEqual(valeur);
  });

  it('seuls les champs connus et les images PNG ou JPEG embarquées sont gardés', () => {
    const f = nettoyerFormulaire({
      ...FORMULAIRE,
      coverImage: 'data:image/svg+xml;base64,PHN2Zz4=',
      piege: '<script>',
      phaseBadge: 'autre',
      investigationPoints: [{ chapitre: 'X', photo: 'javascript:alert(1)' }, { chapitre: '', avis: '' }],
    });
    expect(f.coverImage).toBe('');
    expect(f.piege).toBeUndefined();
    expect(f.phaseBadge).toBe('');
    expect(f.investigationPoints).toEqual([{ chapitre: 'X', moyen: '', avis: '', commentaire: '' }]);
    expect(versColonnes(f).photo_couverture).toBeNull();
  });

  it('N° d’affaire, N° de rapport et propriétaire obligatoires', () => {
    expect(champsManquants(nettoyerFormulaire({}))).toHaveLength(3);
    expect(champsManquants(nettoyerFormulaire(FORMULAIRE))).toEqual([]);
  });
});

describe('administration de la plateforme', () => {
  it('ni liste, ni création, ni lecture, ni décision : 403', async () => {
    auth.getServerSession.mockResolvedValue(sessionAdmin());
    expect((await lire(await lister())).statut).toBe(403);
    expect((await lire(await creer({ formulaire: FORMULAIRE }))).statut).toBe(403);
    expect((await lire(await voir(1))).statut).toBe(403);
    expect((await lire(await decider(1, { statut: 'valide' }))).statut).toBe(403);
    expect(repos.reportRepo.create).not.toHaveBeenCalled();
    expect(repos.reportRepo.decider).not.toHaveBeenCalled();
  });
});

describe('GET /api/reports', () => {
  it('401 sans session ; 403 pour un rôle sans rapports ; chantier invalide : 400', async () => {
    auth.getServerSession.mockResolvedValue(null);
    expect((await lire(await lister())).statut).toBe(401);
    connecte(4);
    expect((await lire(await lister())).statut).toBe(403);
    connecte(3);
    expect((await lire(await lister('http://localhost/api/reports?chantier=5abc'))).statut).toBe(400);
  });

  it('particulier : ses rapports seulement ; chef : chantiers affectés ou ses propres rapports', async () => {
    particulier();
    expect((await lire(await lister())).statut).toBe(200);
    expect(repos.reportRepo.raw).toHaveBeenLastCalledWith(expect.stringContaining('WHERE r.id_utilisateur = ?'), [50]);

    connecte(2);
    expect((await lire(await lister('http://localhost/api/reports?chantier=5'))).statut).toBe(200);
    const [sql, params] = repos.reportRepo.raw.mock.lastCall;
    expect(sql).toContain('r.id_chantier IN (SELECT id_chantier FROM ChantierMembre WHERE id_utilisateur = 10)');
    expect(params).toEqual([1, 10, 5]);
  });
});

describe('POST /api/reports', () => {
  it('particulier : rapport sans entreprise ni validation', async () => {
    particulier();
    const { statut } = await lire(await creer({ formulaire: FORMULAIRE, id_chantier: 5 }));
    expect(statut).toBe(201);
    const donnees = repos.reportRepo.create.mock.lastCall[0];
    expect(donnees).toMatchObject({ id_utilisateur: 50, statut: null, nom_chantier: 'M. Houngbo' });
    expect(donnees.id_entreprise).toBeUndefined();
    expect(emails.sendRapportAValiderEmail).not.toHaveBeenCalled();
  });

  it('champs obligatoires manquants ou formulaire absent : 400', async () => {
    connecte(3);
    expect((await lire(await creer({ formulaire: { noAffaire: 'A' }, id_chantier: 5 }))).statut).toBe(400);
    expect((await lire(await creer({ id_chantier: 5 }))).statut).toBe(400);
    expect(repos.reportRepo.create).not.toHaveBeenCalled();
  });

  it('membre : chantier obligatoire, de son entreprise, et affecté pour un chef', async () => {
    connecte(3);
    expect((await lire(await creer({ formulaire: FORMULAIRE }))).statut).toBe(400);
    expect((await lire(await creer({ formulaire: FORMULAIRE, id_chantier: 6 }))).statut).toBe(403);
    connecte(2, 11);
    expect((await lire(await creer({ formulaire: FORMULAIRE, id_chantier: 5 }))).statut).toBe(403);
    connecte(4);
    expect((await lire(await creer({ formulaire: FORMULAIRE, id_chantier: 5 }))).statut).toBe(403);
    expect(repos.reportRepo.create).not.toHaveBeenCalled();
  });

  it('conducteur : rattaché au chantier, en attente, valideurs prévenus', async () => {
    connecte(3, 23);
    const { statut, corps } = await lire(await creer({ formulaire: FORMULAIRE, id_chantier: '5' }));
    expect(statut).toBe(201);
    expect(corps.data).toMatchObject({ id_rapport: 99, valideurs: 1, valideurs_prevenus: 1 });
    expect(repos.reportRepo.create.mock.lastCall[0]).toMatchObject({
      id_utilisateur: 23, id_entreprise: 1, id_chantier: 5, nom_chantier: 'Villa R+2', statut: 'en_attente',
    });
    expect(emails.sendRapportAValiderEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'chef@exemple.com', numeroRapport: 'R-7', chemin: '/reports/99',
    }));
  });
});

describe('GET /api/reports/[id]', () => {
  it('rapport d’un autre particulier, d’une autre entreprise ou d’un chantier non affecté : 404', async () => {
    particulier(51);
    expect((await lire(await voir(5))).statut).toBe(404);
    connecte(1, 12, 2);
    expect((await lire(await voir(1))).statut).toBe(404);
    connecte(1);
    expect((await lire(await voir(5))).statut).toBe(404);
    connecte(2, 11);
    expect((await lire(await voir(1))).statut).toBe(404);
    connecte(3);
    expect((await lire(await voir('1abc'))).statut).toBe(400);
  });

  it('formulaire complet ; statut seulement pour un rapport d’entreprise', async () => {
    connecte(2);
    const { statut, corps } = await lire(await voir(1));
    expect(statut).toBe(200);
    expect(corps.data.statut).toBe('en_attente');
    expect(corps.data.formulaire.maitreOuvrage).toBe('SCI Lagune');
    expect(corps.data.auteur_email).toBeUndefined();

    particulier();
    const perso = await lire(await voir(5));
    expect(perso.statut).toBe(200);
    expect(perso.corps.data.statut).toBeNull();
  });
});

describe('PUT et DELETE /api/reports/[id]', () => {
  it('seul l’auteur modifie ou supprime : 403 pour un autre membre, même admin', async () => {
    connecte(1, 12);
    expect((await lire(await modifier(1))).statut).toBe(403);
    expect((await lire(await supprimer(1))).statut).toBe(403);
    expect(repos.reportRepo.update).not.toHaveBeenCalled();
    expect(repos.reportRepo.delete).not.toHaveBeenCalled();
  });

  it('rapport validé : ni modifié ni supprimé (409)', async () => {
    connecte(3, 23);
    expect((await lire(await modifier(2))).statut).toBe(409);
    expect((await lire(await supprimer(2))).statut).toBe(409);
  });

  it('rapport rejeté corrigé : repart en attente, décision effacée, valideurs prévenus', async () => {
    connecte(3, 23);
    expect((await lire(await modifier(6))).statut).toBe(200);
    expect(repos.reportRepo.update).toHaveBeenCalledWith(6, expect.objectContaining({
      statut: 'en_attente', commentaire_admin: null, id_validateur: null, date_validation: null, nom_chantier: 'Villa R+2',
    }));
    expect(emails.sendRapportAValiderEmail).toHaveBeenCalledWith(expect.objectContaining({ chemin: '/reports/6' }));
  });

  it('particulier : modification sans statut, suppression de son rapport', async () => {
    particulier();
    expect((await lire(await modifier(5))).statut).toBe(200);
    expect(repos.reportRepo.update.mock.lastCall[1].statut).toBeUndefined();
    expect((await lire(await supprimer(5))).statut).toBe(200);
    expect(repos.reportRepo.delete).toHaveBeenCalledWith(5);
  });
});

describe('POST /api/reports/[id]/decision', () => {
  it('conducteur : 403 ; chef non affecté ou autre entreprise : 404', async () => {
    connecte(3);
    expect((await lire(await decider(1, { statut: 'valide' }))).statut).toBe(403);
    connecte(2, 11);
    expect((await lire(await decider(1, { statut: 'valide' }))).statut).toBe(404);
    connecte(1, 12, 2);
    expect((await lire(await decider(1, { statut: 'valide' }))).statut).toBe(404);
    expect(repos.reportRepo.decider).not.toHaveBeenCalled();
  });

  it('l’auteur ne valide pas son propre rapport', async () => {
    connecte(2);
    expect((await lire(await decider(4, { statut: 'valide' }))).statut).toBe(403);
    expect(repos.reportRepo.decider).not.toHaveBeenCalled();
  });

  it('décision hors ENUM, « en_attente » ou rejet sans motif : 400', async () => {
    connecte(2);
    expect((await lire(await decider(1, { statut: 'bidon' }))).statut).toBe(400);
    expect((await lire(await decider(1, { statut: 'en_attente' }))).statut).toBe(400);
    expect((await lire(await decider(1, { statut: 'rejete', commentaire: '  ' }))).statut).toBe(400);
    expect((await lire(await decider(1, { statut: 'valide', commentaire: 'x'.repeat(2001) }))).statut).toBe(400);
    expect(repos.reportRepo.decider).not.toHaveBeenCalled();
  });

  it('chef affecté : validation enregistrée une seule fois, auteur prévenu', async () => {
    connecte(2);
    const { statut, corps } = await lire(await decider(1, { statut: 'valide', commentaire: 'Bon travail' }));
    expect(statut).toBe(200);
    expect(corps.data.emailEnvoye).toBe(true);
    expect(repos.reportRepo.decider).toHaveBeenCalledWith(1, 'valide', 10, 'Bon travail');
    expect(emails.sendReportDecisionEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'auteur@exemple.com', valide: true, chemin: '/reports/1',
    }));
    // Déjà traité (autre validateur entre-temps)
    connecte(1, 12);
    expect((await lire(await decider(1, { statut: 'rejete', commentaire: 'Non' }))).statut).toBe(409);
  });

  it('rapport d’un particulier : aucune validation possible', async () => {
    connecte(1);
    expect((await lire(await decider(5, { statut: 'valide' }))).statut).toBe(404);
  });
});
