import { getServerSession } from 'next-auth';
import { authOptions } from '../auth/[...nextauth]/options';
import { connectDB } from '../../../../lib/database.js';
import bcrypt from 'bcryptjs';
import { validatePassword, rateLimitCheck } from '../../../../lib/security.js';
import { SECURITY_CONFIG } from '../../../../lib/security-config.js';
import { aLeDroit } from '../../../../lib/droits.js';
import { journaliser } from '../../../../lib/journal-securite.js';

const echec = (error, status = 400) => Response.json({ success: false, error }, { status });
// Texte saisi : chaîne nettoyée, null si vide ; undefined si le champ n'est pas envoyé (colonne inchangée)
const texte = (v) => (v === undefined ? undefined : (typeof v === 'string' && v.trim()) || null);

// UPDATE des seules colonnes définies (noms de colonnes fixés dans ce fichier, jamais venus du client)
async function mettreAJour(db, table, valeurs, cle, id) {
  const colonnes = Object.keys(valeurs).filter((c) => valeurs[c] !== undefined);
  if (!colonnes.length) return;
  await db.execute(
    `UPDATE ${table} SET ${colonnes.map((c) => `${c} = ?`).join(', ')} WHERE ${cle} = ?`,
    [...colonnes.map((c) => valeurs[c]), id]
  );
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return Response.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }

    const db = await connectDB();
    const userId = parseInt(session.user.id, 10);

    const [rows] = await db.execute(
      `SELECT u.id_utilisateur, u.nom, u.prenom, u.email, u.telephone, u.photo_url,
              u.id_entreprise, u.id_role_entreprise,
              e.nom AS entreprise_nom, e.adresse AS entreprise_adresse,
              e.pays AS entreprise_pays, e.telephone AS entreprise_telephone,
              e.email_contact AS entreprise_email_contact, e.logo_url AS entreprise_logo_url
       FROM Utilisateur u
       LEFT JOIN Entreprise e ON u.id_entreprise = e.id_entreprise
       WHERE u.id_utilisateur = ?`,
      [userId]
    );

    if (!rows.length) {
      return Response.json({ success: false, error: 'Utilisateur non trouvé' }, { status: 404 });
    }

    return Response.json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('GET /api/profil:', error);
    return Response.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return Response.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }

    const body = await request.json();
    const userId = parseInt(session.user.id, 10);
    const db = await connectDB();

    // ── Changement de mot de passe (flux séparé) ──────────────────────────
    if (body.changerMotDePasse) {
      const { ancien_mot_de_passe, nouveau_mot_de_passe } = body;

      if (!ancien_mot_de_passe || !nouveau_mot_de_passe) {
        return Response.json({ success: false, error: 'Champs manquants' }, { status: 400 });
      }
      // Une session laissée ouverte ne doit pas permettre de deviner le mot de passe actuel
      const { maxAttempts, windowMs } = SECURITY_CONFIG.rateLimits.login;
      if (!(await rateLimitCheck(`profil-mdp:${userId}`, maxAttempts, windowMs)).allowed) {
        return echec('Trop de tentatives. Réessayez dans quelques minutes.', 429);
      }
      const regle = validatePassword(nouveau_mot_de_passe);
      if (!regle.isValid) {
        return Response.json({ success: false, error: regle.error }, { status: 400 });
      }

      const [[userRow]] = await db.execute(
        'SELECT mot_de_passe FROM Utilisateur WHERE id_utilisateur = ?',
        [userId]
      );

      if (!userRow?.mot_de_passe) {
        return Response.json({ success: false, error: 'Impossible de vérifier le mot de passe actuel (compte Google ?)' }, { status: 400 });
      }

      const valid = await bcrypt.compare(ancien_mot_de_passe, userRow.mot_de_passe);
      if (!valid) {
        return Response.json({ success: false, error: 'Mot de passe actuel incorrect' }, { status: 400 });
      }

      const hashed = await bcrypt.hash(regle.value, 12);
      await db.execute(
        'UPDATE Utilisateur SET mot_de_passe = ? WHERE id_utilisateur = ?',
        [hashed, userId]
      );
      await journaliser('mot_de_passe_modifie', { session, request });

      return Response.json({ success: true, message: 'Mot de passe modifié avec succès' });
    }

    // ── Mise à jour infos personnelles + entreprise ───────────────────────
    // Seuls les champs envoyés changent : un champ absent ne vide pas la colonne
    const perso = { prenom: texte(body.prenom), nom: texte(body.nom), telephone: texte(body.telephone) };
    if (perso.prenom === null || perso.nom === null) return echec('Le nom et le prénom sont requis');

    const entreprise = {
      nom: texte(body.entreprise_nom),
      adresse: texte(body.entreprise_adresse),
      email_contact: texte(body.entreprise_email_contact),
      pays: texte(body.entreprise_pays),
      telephone: texte(body.entreprise_telephone),
    };
    const modifieEntreprise = Object.values(entreprise).some((v) => v !== undefined);
    if (modifieEntreprise) {
      // Même règle que la page Paramètres : seul l'admin de l'entreprise la modifie
      if (!session.user.entrepriseId || !aLeDroit(session.user.roleEntreprise, 'gererEntreprise')) {
        return echec("Seul l'administrateur peut modifier l'entreprise", 403);
      }
      if (entreprise.nom === null) return echec("Le nom de l'entreprise est requis");
    }

    await mettreAJour(db, 'Utilisateur', perso, 'id_utilisateur', userId);
    if (modifieEntreprise) {
      await mettreAJour(db, 'Entreprise', entreprise, 'id_entreprise', parseInt(session.user.entrepriseId, 10));
    }

    return Response.json({ success: true, message: 'Profil mis à jour' });
  } catch (error) {
    console.error('PUT /api/profil:', error);
    return Response.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}
