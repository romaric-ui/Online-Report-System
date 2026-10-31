import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requete, sessionAdmin, sessionMembre, lire } from '../helpers/api.js';

const auth = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const messageRepo = vi.hoisted(() => ({ raw: vi.fn(), reply: vi.fn() }));
const email = vi.hoisted(() => ({ sendMessageReplyEmail: vi.fn() }));
const notif = vi.hoisted(() => ({ createNotification: vi.fn() }));
vi.mock('next-auth', () => auth);
vi.mock('../../src/app/api/auth/[...nextauth]/options.js', () => ({ authOptions: {} }));
vi.mock('../../lib/repositories/message.repository.js', () => ({ messageRepo }));
vi.mock('../../lib/email-service.js', () => email);
vi.mock('../../lib/notifications.js', () => notif);

const { POST } = await import('../../src/app/api/admin/messages/reply/route.js');

const MESSAGE = { id_message: 8, id_utilisateur: 21, sujet: 'Facture', email: 'client@chantier.bj', prenom: 'Koffi', nom: 'Agbo' };
const repondre = (corps) => POST(requete('POST', { corps }));

beforeEach(() => {
  auth.getServerSession.mockReset().mockResolvedValue(sessionAdmin());
  messageRepo.raw.mockReset().mockResolvedValue([MESSAGE]);
  messageRepo.reply.mockReset().mockResolvedValue({});
  email.sendMessageReplyEmail.mockReset().mockResolvedValue({ success: true });
  notif.createNotification.mockReset().mockResolvedValue({});
});

describe('POST /api/admin/messages/reply', () => {
  it('403 pour un compte non admin, même admin d’entreprise', async () => {
    auth.getServerSession.mockResolvedValue(sessionMembre(1));
    expect((await lire(await repondre({ id_message: 8, reponse: 'Bonjour' }))).statut).toBe(403);
    expect(email.sendMessageReplyEmail).not.toHaveBeenCalled();
  });

  it('le destinataire est lu en base : un « to » envoyé par le navigateur est ignoré', async () => {
    const { statut } = await lire(await repondre({ id_message: 8, reponse: 'Bonjour', to: 'pirate@exemple.com', email: 'pirate@exemple.com' }));
    expect(statut).toBe(200);
    expect(messageRepo.raw.mock.calls[0][1]).toEqual([8]);
    expect(email.sendMessageReplyEmail).toHaveBeenCalledWith({
      to: 'client@chantier.bj', nomDestinataire: 'Koffi Agbo', sujet: 'Facture', reponse: 'Bonjour',
    });
  });

  it('enregistre la réponse et notifie l’auteur après l’envoi', async () => {
    await repondre({ id_message: 8, reponse: '  Bonjour  ' });
    expect(messageRepo.reply).toHaveBeenCalledWith(8, 'Bonjour', 1);
    expect(notif.createNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: 21 }));
  });

  it('email en échec : 502 et message laissé à traiter', async () => {
    email.sendMessageReplyEmail.mockResolvedValue({ success: false });
    expect((await lire(await repondre({ id_message: 8, reponse: 'Bonjour' }))).statut).toBe(502);
    expect(messageRepo.reply).not.toHaveBeenCalled();
  });

  it('404 pour un message inexistant', async () => {
    messageRepo.raw.mockResolvedValue([]);
    expect((await lire(await repondre({ id_message: 999, reponse: 'Bonjour' }))).statut).toBe(404);
  });

  it('400 pour une réponse vide, trop longue ou un identifiant invalide', async () => {
    for (const corps of [
      { id_message: 8, reponse: '   ' },
      { id_message: 8, reponse: 'x'.repeat(5001) },
      { id_message: 'abc', reponse: 'Bonjour' },
    ]) {
      expect((await lire(await repondre(corps))).statut).toBe(400);
    }
    expect(email.sendMessageReplyEmail).not.toHaveBeenCalled();
  });
});
