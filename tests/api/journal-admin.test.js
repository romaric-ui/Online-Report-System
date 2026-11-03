import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requete, sessionAdmin, sessionMembre, lire } from '../helpers/api.js';
import { fausseConnexion } from '../helpers/fausse-connexion.js';

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const db = vi.hoisted(() => ({ connectDB: vi.fn() }));
const journal = vi.hoisted(() => ({ journaliser: vi.fn() }));
vi.mock('next-auth', () => auth);
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/database.js', () => db);
vi.mock('../../lib/journal-securite.js', () => journal);

const route = await import('../../src/app/api/admin/journal/route.js');
const { TYPES_ALERTE } = await import('../../lib/evenements-securite.js');

let conn;
beforeEach(() => {
  auth.getServerSession.mockReset().mockResolvedValue(sessionAdmin());
  journal.journaliser.mockReset();
  conn = fausseConnexion([
    ['COUNT(*) AS total', [{ total: 120 }]],
    ['FROM JournalSecurite j', [{ id_evenement: 1, type: 'acces_refuse', ip: '41.85.1.2' }]],
    ['AS alertes_24h', [{ alertes_24h: '3', alertes_7j: '8', ips_24h: 2, emails_7j: '1' }]],
  ]);
  db.connectDB.mockResolvedValue(conn);
});

const consulter = (query = '') => route.GET(requete('GET', { url: `http://localhost/api/admin/journal${query}` }));
const liste = () => conn.trouver('ORDER BY j.created_at')[0];

describe('GET /api/admin/journal', () => {
  it('401 sans session, 403 pour un admin d’entreprise', async () => {
    auth.getServerSession.mockResolvedValue(null);
    expect((await lire(await consulter())).statut).toBe(401);
    auth.getServerSession.mockResolvedValue(sessionMembre(1));
    expect((await lire(await consulter())).statut).toBe(403);
    expect(conn.requetes).toHaveLength(0);
  });

  it('événements, pagination par 50 et chiffres clés', async () => {
    const { statut, corps } = await lire(await consulter('?page=3'));
    expect(statut).toBe(200);
    expect(corps.data).toMatchObject({ total: 120, page: 3, pages: 3, stats: { alertes24h: 3, alertes7j: 8, ips24h: 2, emails7j: 1 } });
    expect(corps.data.evenements).toHaveLength(1);
    expect(liste().params.slice(-2)).toEqual([50, 100]);
  });

  it('filtres transmis en paramètres, jamais dans le SQL', async () => {
    await consulter('?type=acces_refuse&compte=12&ip=41.85.1.2&du=2026-11-01&au=2026-11-03');
    const { sql, params } = liste();
    expect(sql).toContain('j.type = ?');
    expect(sql).toContain('(j.id_utilisateur = ? OR j.id_cible = ?)');
    expect(params.slice(0, 7)).toEqual(['acces_refuse', 12, 12, '41.85.1.2', '2026-11-01', '2026-11-03', 50]);
    expect(sql).not.toContain('41.85.1.2');
  });

  it('niveau « alerte » : types d’alerte seulement', async () => {
    await consulter('?niveau=alerte');
    expect(liste().params[0]).toEqual(TYPES_ALERTE);
    expect(TYPES_ALERTE).toContain('acces_refuse');
    expect(TYPES_ALERTE).not.toContain('connexion_reussie');
  });

  it.each([
    ['?type=inconnu', "Type d'événement inconnu"],
    ['?niveau=tout', 'Niveau inconnu'],
    ['?compte=12abc', null],
    ["?ip=1.2.3.4' OR 1=1", 'Adresse IP invalide'],
    ['?du=03/11/2026', 'Date de début invalide (format AAAA-MM-JJ)'],
    ['?au=2026-13-45', 'Date de fin invalide (format AAAA-MM-JJ)'],
  ])('valeur refusée : %s', async (query, message) => {
    const { statut, corps } = await lire(await consulter(encodeURI(query)));
    expect(statut).toBe(400);
    if (message) expect(corps.error.message).toBe(message);
    expect(conn.requetes).toHaveLength(0);
  });
});
