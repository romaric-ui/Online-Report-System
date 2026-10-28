// API pour demander la réinitialisation du mot de passe
import { connectDB } from '../../../../../lib/database.js';
import { validateEmail, rateLimitCheck, getClientIp } from '../../../../../lib/security.js';
import { SECURITY_CONFIG, SECURITY_MESSAGES } from '../../../../../lib/security-config.js';
import { generateCode, CODE_TTL_MS } from '../../../../../lib/auth-codes.js';
import { sendResetCodeEmail } from '../../../../../lib/email-service.js';

// Réponse identique que le compte existe ou non : la route ne révèle pas les emails inscrits
const GENERIC_SUCCESS = {
  success: true,
  message: 'Si cet email existe, un code de réinitialisation a été envoyé'
};

export async function POST(request) {
  try {
    const { email } = await request.json();

    // Validation de l'email
    const emailValidation = validateEmail(email);
    if (!emailValidation.isValid) {
      return Response.json({
        success: false,
        error: 'Format d\'email invalide'
      }, { status: 400 });
    }

    const cleanEmail = emailValidation.value;

    const { codeSend } = SECURITY_CONFIG.rateLimits;
    const ip = getClientIp(request.headers);
    const byEmail = await rateLimitCheck(`reset-send:${cleanEmail}`, codeSend.maxAttempts, codeSend.windowMs);
    const byIp = await rateLimitCheck(`reset-send-ip:${ip}`, codeSend.maxAttemptsPerIp, codeSend.windowMs);
    if (!byEmail.allowed || !byIp.allowed) {
      return Response.json({ success: false, error: SECURITY_MESSAGES.rateLimitExceeded }, { status: 429 });
    }

    const db = await connectDB();

    // Vérifier si l'utilisateur existe
    const [users] = await db.execute(
      'SELECT id_utilisateur, nom, prenom FROM Utilisateur WHERE email = ? LIMIT 1',
      [cleanEmail]
    );

    if (users.length === 0) {
      return Response.json(GENERIC_SUCCESS);
    }

    const user = users[0];

    // Générer un code de réinitialisation à 6 chiffres
    const resetCode = generateCode();
    const expiresAt = new Date(Date.now() + CODE_TTL_MS);

    // Supprimer les anciens codes pour cet utilisateur
    await db.execute(
      'DELETE FROM PasswordReset WHERE id_utilisateur = ?',
      [user.id_utilisateur]
    );
    
    // Insérer le nouveau code
    await db.execute(
      'INSERT INTO PasswordReset (id_utilisateur, code, email, expires_at) VALUES (?, ?, ?, ?)',
      [user.id_utilisateur, resetCode, cleanEmail, expiresAt]
    );

    // Un échec d'envoi est journalisé par le service sans changer la réponse,
    // sinon il trahirait l'existence du compte.
    await sendResetCodeEmail(cleanEmail, resetCode, `${user.prenom || ''} ${user.nom || ''}`.trim());

    return Response.json(GENERIC_SUCCESS);
    
  } catch (error) {
    console.error('Erreur mot de passe oublié:', error.message);
    
    return Response.json({
      success: false,
      error: 'Erreur lors de l\'envoi du lien de réinitialisation'
    }, { status: 500 });
  }
}