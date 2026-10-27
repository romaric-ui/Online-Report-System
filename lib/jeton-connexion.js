// Jeton de connexion à usage unique : remis par /api/auth/verify-otp quand l'email
// vient d'être vérifié, échangé une seule fois contre une session (provider « jeton »).
// Seul le sha256 est stocké : une fuite de la table ne permet pas de se connecter.
import crypto from 'crypto';
import { userRepo } from './repositories/user.repository.js';

export const JETON_TTL_MINUTES = 5;

function hacher(jeton) {
  return crypto.createHash('sha256').update(String(jeton)).digest('hex');
}

/** Crée un jeton pour `userId` dans la transaction `conn` et le renvoie en clair. */
export async function creerJetonConnexion(conn, userId) {
  const jeton = crypto.randomBytes(32).toString('base64url');
  await conn.query('DELETE FROM JetonConnexion WHERE expires_at <= NOW()');
  await conn.query(
    `INSERT INTO JetonConnexion (id_utilisateur, jeton_hash, expires_at)
     VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ${JETON_TTL_MINUTES} MINUTE))`,
    [userId, hacher(jeton)]
  );
  return jeton;
}

/** Consomme le jeton (supprimé dans tous les cas) et renvoie l'id du compte, ou null. */
export async function consommerJetonConnexion(jeton) {
  if (typeof jeton !== 'string' || jeton.length < 40 || jeton.length > 64) return null;

  return userRepo.transaction(async (conn) => {
    const [rows] = await conn.query(
      'SELECT id, id_utilisateur, expires_at > NOW() AS valide FROM JetonConnexion WHERE jeton_hash = ? FOR UPDATE',
      [hacher(jeton)]
    );
    if (!rows.length) return null;
    await conn.query('DELETE FROM JetonConnexion WHERE id = ?', [rows[0].id]);
    return Number(rows[0].valide) === 1 ? rows[0].id_utilisateur : null;
  });
}
