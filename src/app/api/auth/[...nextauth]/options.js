import GoogleProvider from 'next-auth/providers/google';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { userRepo } from '../../../../../lib/repositories/user.repository.js';
import { rateLimitCheck, rateLimitReset, getClientIp } from '../../../../../lib/security.js';
import { codeLimiteAtteinte } from '../../../../../lib/erreur-connexion.js';
import { SECURITY_CONFIG } from '../../../../../lib/security-config.js';
import { consommerJetonConnexion } from '../../../../../lib/jeton-connexion.js';
import { journaliser } from '../../../../../lib/journal-securite.js';

// Le jeton relit le compte en base au plus une fois par minute :
// un blocage, un changement de rôle ou d'entreprise s'applique sans reconnexion.
const TOKEN_REFRESH_MS = 60 * 1000;

// Comparé quand l'email est inconnu ou le compte sans mot de passe (Google) : la réponse
// prend alors le même temps qu'un vrai essai et ne révèle pas quels emails sont inscrits
const HASH_FACTICE = '$2b$12$XT6IkxpomKcM5S2tI4KHhOh.ZhFoBI7ubOhXsKBlvb8771Jj.SpVi';

// Empreinte du mot de passe gardée dans le jeton : s'il change (profil, mot de passe oublié),
// les sessions ouvertes avant sont révoquées à la relecture suivante du compte
export function empreinteMotDePasse(hash) {
  return crypto.createHash('sha256').update(String(hash || '')).digest('hex').slice(0, 16);
}

function applyDbUser(token, dbUser) {
  token.userId = dbUser.id_utilisateur;
  token.nom = dbUser.nom;
  token.prenom = dbUser.prenom;
  token.email = dbUser.email;
  token.provider_id = dbUser.provider_id;
  token.isGoogleUser = dbUser.provider === 'google';
  token.role = dbUser.id_role === 1 ? 'admin' : 'user';
  token.entrepriseId = dbUser.id_entreprise;
  token.roleEntreprise = dbUser.id_role_entreprise != null ? parseInt(dbUser.id_role_entreprise, 10) : null;
  token.photoUrl = dbUser.photo_url || null;
  token.blocked = dbUser.statut === 'bloque';
  token.refreshedAt = Date.now();
}

export const authOptions = {
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials, req) {
        try {
          const email = String(credentials?.email || '').trim().toLowerCase();
          if (!email || !credentials?.password) return null;

          // Limite par email (non falsifiable) et par IP
          const { login } = SECURITY_CONFIG.rateLimits;
          const ip = getClientIp(req?.headers);
          // Échecs journalisés sans l'email ; l'en-tête reçu sert à régler PROXYS_DE_CONFIANCE
          const echec = (motif, userId = null) => journaliser('connexion_echouee', {
            ip, userId, detail: `${motif} ; x-forwarded-for : ${req?.headers?.['x-forwarded-for'] ?? 'absent'}`,
          });
          const byEmail = await rateLimitCheck(`login:${email}`, login.maxAttempts, login.windowMs);
          const byIp = await rateLimitCheck(`login-ip:${ip}`, login.maxAttemptsPerIp, login.windowMs);
          if (!byEmail.allowed || !byIp.allowed) {
            await echec('limite');
            // Temps restant jusqu'à la fin de la plus longue des limites atteintes, affiché par la page ;
            // jamais plus que la fenêtre (15 minutes), même si l'horloge de la base avance sur celle du serveur
            const fin = Math.max(...[byEmail, byIp].filter((l) => !l.allowed).map((l) => Number(l.resetTime) || 0));
            throw new Error(codeLimiteAtteinte(Math.min((fin - Date.now()) / 1000, login.windowMs / 1000)));
          }

          const user = await userRepo.findByEmail(email);

          if (!user?.mot_de_passe) {
            await bcrypt.compare(String(credentials.password), HASH_FACTICE);
            await echec('identifiants');
            return null;
          }

          // Mot de passe vérifié AVANT le statut : sans le bon mot de passe,
          // on ne révèle pas qu'un compte est bloqué ou non vérifié
          const isValid = await bcrypt.compare(String(credentials.password), user.mot_de_passe);
          if (!isValid) {
            await echec('identifiants', user.id_utilisateur);
            return null;
          }

          await rateLimitReset(`login:${email}`);

          if (user.statut === 'bloque') {
            await journaliser('connexion_compte_bloque', { ip, userId: user.id_utilisateur, detail: 'identifiants' });
            throw new Error('ACCOUNT_BLOCKED');
          }

          // ✅ NEW: bloquer si email non vérifié (uniquement pour login credentials,
          // Google a déjà validé l'email côté provider donc createGoogleUser pose email_verifie=1)
          if (Number(user.email_verifie) !== 1) {
            throw new Error('EMAIL_NOT_VERIFIED');
          }

          const normalizedRole = user.id_role === 1 ? 'admin' : 'user';

          return {
            id: user.id_utilisateur.toString(),
            email: user.email,
            name: `${user.prenom} ${user.nom}`,
            role: normalizedRole
          };
        } catch (error) {
          // Erreurs metier remontees telles quelles vers NextAuth (« RATE_LIMITED:<secondes> » compris)
          const code = String(error.message).split(':')[0];
          if (['ACCOUNT_BLOCKED', 'EMAIL_NOT_VERIFIED', 'RATE_LIMITED'].includes(code)) throw error;
          return null;
        }
      }
    }),
    // Jeton à usage unique remis par /api/auth/verify-otp juste après la vérification de l'email
    CredentialsProvider({
      id: 'jeton',
      name: 'Jeton',
      credentials: { token: { label: 'Jeton', type: 'text' } },
      async authorize(credentials) {
        try {
          const userId = await consommerJetonConnexion(credentials?.token);
          if (!userId) return null;

          const user = await userRepo.findOneBy('id_utilisateur = ?', [userId]);
          if (!user || user.statut === 'bloque' || Number(user.email_verifie) !== 1) return null;

          return {
            id: user.id_utilisateur.toString(),
            email: user.email,
            name: `${user.prenom} ${user.nom}`,
            role: user.id_role === 1 ? 'admin' : 'user'
          };
        } catch (error) {
          console.error('Connexion par jeton:', error);
          return null;
        }
      }
    }),
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      authorization: {
        params: {
          prompt: "select_account",
          access_type: "offline",
          response_type: "code"
        }
      }
    })
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider === 'google') {
        try {
          // Seule une adresse confirmée par Google peut ouvrir ou rejoindre un compte
          // (champ absent = non confirmée : on exige un vrai `true`)
          if (profile?.email_verified !== true) return false;
          const existingUser = await userRepo.findByEmail(user.email);

          if (existingUser) {
            if (existingUser.statut === 'bloque') {
              await journaliser('connexion_compte_bloque', { userId: existingUser.id_utilisateur, detail: 'google' });
              // L'accueil lit ?error= pour afficher le message dans la fenêtre de connexion
              return '/?error=ACCOUNT_BLOCKED';
            }
            if (existingUser.id_role === 1) {
              await journaliser('connexion_echouee', {
                userId: existingUser.id_utilisateur, detail: 'google refusé pour un compte admin',
              });
              return false;
            }
            if (!existingUser.provider_id) {
              // Compte jamais vérifié : son mot de passe a pu être choisi par quelqu'un qui ne
              // possède pas cette adresse (inscription au nom d'un autre). Il est effacé quand
              // le vrai propriétaire, prouvé par Google, prend le compte.
              const nonVerifie = Number(existingUser.email_verifie) !== 1;
              await userRepo.raw(
                `UPDATE Utilisateur SET provider_id = ?, provider = ?, email_verifie = 1${nonVerifie ? ', mot_de_passe = NULL' : ''}
                 WHERE id_utilisateur = ?`,
                [user.id, 'google', existingUser.id_utilisateur]
              );
              await journaliser('compte_google_lie', {
                userId: existingUser.id_utilisateur,
                entrepriseId: existingUser.id_entreprise,
                detail: nonVerifie ? 'compte non vérifié : mot de passe effacé' : null,
              });
            }
            return true;
          }

          await userRepo.createGoogleUser(profile);
          return true;

        } catch (error) {
          console.error('Erreur lors de la connexion Google:', error);
          return false;
        }
      }
      return true;
    },

    async jwt({ token, user, account, trigger }) {
      try {
        if (user) {
          // Connexion (identifiants, Google ou jeton) : seul moment où `user` est fourni
          const dbUser = await userRepo.findByEmail(user.email);
          if (dbUser) {
            applyDbUser(token, dbUser);
            token.empreinte = empreinteMotDePasse(dbUser.mot_de_passe);
            token.revoked = false;
            await userRepo.updateLastLogin(dbUser.id_utilisateur);
            await journaliser('connexion_reussie', {
              userId: dbUser.id_utilisateur,
              entrepriseId: dbUser.id_entreprise,
              detail: account?.provider ?? null,
            });
          }
        } else if (
          token.userId &&
          (trigger === 'update' || Date.now() - (token.refreshedAt || 0) > TOKEN_REFRESH_MS)
        ) {
          const dbUser = await userRepo.findOneBy('id_utilisateur = ?', [token.userId]);
          if (dbUser) {
            const empreinte = empreinteMotDePasse(dbUser.mot_de_passe);
            // Jeton émis avant l'empreinte : on la pose sans déconnecter
            if (token.empreinte && token.empreinte !== empreinte) token.revoked = true;
            else token.empreinte = empreinte;
            applyDbUser(token, dbUser);
          } else {
            token.blocked = true; // compte supprimé
          }
        }
      } catch (error) {
        // Base indisponible : on garde le jeton tel quel plutôt que de déconnecter
        console.error('Erreur lors de la récupération des données utilisateur:', error);
      }
      return token;
    },

    async session({ session, token }) {
      // Compte bloqué ou supprimé : session sans identité, les API répondent 401
      // et le middleware déconnecte au prochain chargement de page
      if (token?.blocked) {
        return { expires: session.expires, user: {}, blocked: true };
      }
      // Mot de passe changé depuis l'ouverture de cette session : même traitement
      if (token?.revoked) {
        return { expires: session.expires, user: {}, revoked: true };
      }
      if (token) {
        session.user.id = token.userId;
        session.user.nom = token.nom;
        session.user.prenom = token.prenom;
        session.user.email = token.email;
        session.user.role = token.role || 'user';
        session.user.isGoogleUser = token.isGoogleUser;
        session.user.entrepriseId = token.entrepriseId;
        session.user.roleEntreprise = token.roleEntreprise;
        session.user.photoUrl = token.photoUrl || null;
        session.user.needsOnboarding = !token.entrepriseId && token.isGoogleUser;
      }
      return session;
    }
  },

  pages: {
    signIn: '/',
    newUser: '/bienvenue',
  },

  session: {
    strategy: 'jwt',
    maxAge: 24 * 60 * 60,
    updateAge: 24 * 60 * 60,
  },

  secret: process.env.NEXTAUTH_SECRET,
};