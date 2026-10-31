import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fausseConnexion } from '../helpers/fausse-connexion.js';

const userRepo = vi.hoisted(() => ({ raw: vi.fn() }));
const email = vi.hoisted(() => ({ sendOTPEmail: vi.fn() }));
vi.mock('../../lib/repositories/user.repository.js', () => ({ userRepo }));
vi.mock('../../lib/email-service.js', () => email);

const {
  generateCode, issueVerificationCode, checkVerificationCode, checkResetCode, CODE_MAX_ATTEMPTS,
} = await import('../../lib/auth-codes.js');

const ligneOtp = (tentatives = 0) => ({ id: 5, user_id: 42, email: 'chef@chantier.bj', otp_code: '123456', tentatives });

beforeEach(() => {
  userRepo.raw.mockReset().mockResolvedValue([]);
  email.sendOTPEmail.mockReset().mockResolvedValue({ success: true });
});

describe('generateCode', () => {
  it('toujours 6 chiffres, zéros de tête compris', () => {
    for (let i = 0; i < 500; i++) expect(generateCode()).toMatch(/^\d{6}$/);
  });

  it('ne répète pas le même code', () => {
    const codes = new Set(Array.from({ length: 200 }, generateCode));
    expect(codes.size).toBeGreaterThan(190);
  });
});

describe('issueVerificationCode', () => {
  it('lie le code à l’id ET à l’email du compte, et l’envoie à cette adresse', async () => {
    const user = { id_utilisateur: 42, email: 'chef@chantier.bj', prenom: 'Awa', nom: 'Kossou' };
    const res = await issueVerificationCode(user);

    expect(res).toEqual({ success: true });
    const [suppression, insertion] = userRepo.raw.mock.calls;
    expect(suppression[0]).toMatch(/DELETE FROM otp_verification WHERE user_id = \?/);
    expect(insertion[0]).toMatch(/INSERT INTO otp_verification/);
    expect(insertion[1].slice(0, 2)).toEqual([42, 'chef@chantier.bj']);
    expect(insertion[1][2]).toMatch(/^\d{6}$/);
    expect(email.sendOTPEmail).toHaveBeenCalledWith('chef@chantier.bj', insertion[1][2], 'Awa Kossou');
  });
});

describe('checkVerificationCode', () => {
  it('exige que l’email du code soit celui du compte (jointure)', async () => {
    const conn = fausseConnexion([['FROM otp_verification', [ligneOtp()]]]);
    await checkVerificationCode(conn, 'chef@chantier.bj', '123456');
    const select = conn.trouver('SELECT')[0];
    expect(select.sql).toMatch(/u\.email = o\.email/);
    expect(select.sql).toMatch(/expires_at > NOW\(\)/);
    expect(select.sql).toMatch(/FOR UPDATE/);
    expect(select.params).toEqual(['chef@chantier.bj']);
  });

  it('bon code : renvoie l’id du compte lu en base', async () => {
    const conn = fausseConnexion([['FROM otp_verification', [ligneOtp()]]]);
    expect(await checkVerificationCode(conn, 'chef@chantier.bj', '123456')).toEqual({ ok: true, userId: 42 });
    expect(conn.trouver('SET tentatives')).toHaveLength(0);
  });

  it('mauvais code : compte l’essai et annonce les essais restants', async () => {
    const conn = fausseConnexion([['FROM otp_verification', [ligneOtp(0)]]]);
    const res = await checkVerificationCode(conn, 'chef@chantier.bj', '000000');
    expect(res).toEqual({ ok: false, error: 'Code incorrect. Il vous reste 4 essais.' });
    expect(conn.trouver('SET tentatives = tentatives + 1')[0].params).toEqual([5]);
  });

  it('avant-dernier essai raté : « 1 essai » au singulier', async () => {
    const conn = fausseConnexion([['FROM otp_verification', [ligneOtp(CODE_MAX_ATTEMPTS - 2)]]]);
    const res = await checkVerificationCode(conn, 'chef@chantier.bj', '000000');
    expect(res.error).toBe('Code incorrect. Il vous reste 1 essai.');
  });

  it(`${CODE_MAX_ATTEMPTS}e échec : le code est détruit`, async () => {
    const conn = fausseConnexion([['FROM otp_verification', [ligneOtp(CODE_MAX_ATTEMPTS - 1)]]]);
    const res = await checkVerificationCode(conn, 'chef@chantier.bj', '000000');
    expect(res).toEqual({ ok: false, error: 'Trop de tentatives. Demandez un nouveau code.' });
    expect(conn.trouver('DELETE FROM otp_verification')[0].params).toEqual([5]);
  });

  it('code déjà épuisé : refusé même s’il est juste', async () => {
    const conn = fausseConnexion([['FROM otp_verification', [ligneOtp(CODE_MAX_ATTEMPTS)]]]);
    const res = await checkVerificationCode(conn, 'chef@chantier.bj', '123456');
    expect(res.ok).toBe(false);
    expect(conn.trouver('DELETE FROM otp_verification')).toHaveLength(1);
  });

  it('code absent ou expiré : message générique', async () => {
    const conn = fausseConnexion([['FROM otp_verification', []]]);
    expect(await checkVerificationCode(conn, 'inconnu@x.bj', '123456'))
      .toEqual({ ok: false, error: 'Code invalide ou expiré. Demandez un nouveau code.' });
  });

  it('refuse un code vide, plus long ou d’un autre type', async () => {
    for (const essai of [undefined, '', '1234567', 123456, '12345']) {
      const conn = fausseConnexion([['FROM otp_verification', [ligneOtp()]]]);
      const res = await checkVerificationCode(conn, 'chef@chantier.bj', essai);
      if (essai === 123456) expect(res.ok).toBe(true); // nombre = même code
      else expect(res.ok, String(essai)).toBe(false);
    }
  });
});

describe('checkResetCode', () => {
  const ligneReset = (tentatives = 0) => ({ id: 9, email: 'chef@chantier.bj', code: '654321', used: 0, tentatives });

  it('ne lit qu’un code non utilisé et non expiré', async () => {
    const conn = fausseConnexion([['FROM PasswordReset', [ligneReset()]]]);
    const res = await checkResetCode(conn, 'chef@chantier.bj', '654321');
    expect(res).toEqual({ ok: true, reset: ligneReset() });
    expect(conn.requetes[0].sql).toMatch(/used = 0 AND expires_at > NOW\(\)/);
  });

  it('compte les essais ratés sur PasswordReset', async () => {
    const conn = fausseConnexion([['FROM PasswordReset', [ligneReset(CODE_MAX_ATTEMPTS - 1)]]]);
    const res = await checkResetCode(conn, 'chef@chantier.bj', '111111');
    expect(res.ok).toBe(false);
    expect(conn.trouver('DELETE FROM PasswordReset')[0].params).toEqual([9]);
  });
});
