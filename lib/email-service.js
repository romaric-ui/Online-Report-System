// Service d'email unique : tous les envois de l'application passent par ici.
// Chaque fonction renvoie { success, messageId } ou { success: false, error } et ne lève jamais :
// c'est l'appelant qui décide si un échec doit être signalé à l'utilisateur.
// Tout texte venu de la base ou d'une saisie est échappé (echapperHtml) avant d'entrer dans le HTML.
import nodemailer from 'nodemailer';
import { echapperHtml as e } from './security.js';

const APP_NAME = 'PROJECTRA';
const APP_URL = process.env.NEXTAUTH_URL || 'http://localhost:3000';

// Un serveur SMTP muet ne doit pas bloquer une requête plus de quelques secondes
const DELAI_MS = 15000;

let transporter = null;

function identifiants() {
  return {
    user: process.env.EMAIL_USER || process.env.GMAIL_USER,
    pass: process.env.EMAIL_PASSWORD || process.env.GMAIL_APP_PASSWORD,
  };
}

function obtenirTransporteur() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: identifiants(),
      connectionTimeout: DELAI_MS,
      greetingTimeout: DELAI_MS,
      socketTimeout: DELAI_MS,
      // Certificat du serveur toujours vérifié en production. En développement seulement,
      // un antivirus ou un proxy Windows qui intercepte le TLS ne doit pas bloquer les tests.
      tls: {
        rejectUnauthorized: process.env.NODE_ENV === 'production',
      },
    });
  }
  return transporter;
}

async function envoyer({ to, subject, html, text, expediteur = 'Support' }) {
  const { user, pass } = identifiants();
  if (!user || !pass) {
    console.error('Email non envoyé : EMAIL_USER ou EMAIL_PASSWORD manquant');
    return { success: false, error: 'Service email non configuré' };
  }
  try {
    const info = await obtenirTransporteur().sendMail({
      from: `"${APP_NAME} — ${expediteur}" <${user}>`,
      to,
      subject,
      html,
      text,
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error(`Envoi d'email impossible (${subject}) :`, error.message);
    return { success: false, error: error.message };
  }
}

// ---------------------------------------------------------------------------
// Gabarit commun : styles en ligne (beaucoup de messageries ignorent <style>),
// palette ardoise + orange sécurité, texte sombre sur le bouton orange.
// ---------------------------------------------------------------------------
const C = {
  ardoise: '#1C2329',
  gris: '#5C6873',
  discret: '#76818B',
  bordure: '#E3E7EA',
  fond: '#F4F6F7',
  orange: '#EF5B0C',
  orangeVif: '#FF7426',
  nuit: '#0B0F13',
  craie: '#ECEFF1',
  craie2: '#A7B0B8',
  vert: '#1E7B45',
  rouge: '#B42318',
};

function gabarit({ titre, corps }) {
  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${titre}</title></head>
<body style="margin:0;padding:0;background:${C.fond};font-family:Arial,Helvetica,sans-serif;color:${C.ardoise};">
  <div style="max-width:600px;margin:0 auto;padding:24px 12px;">
    <div style="background:${C.ardoise};padding:22px 28px;border-bottom:4px solid ${C.orange};">
      <div style="color:${C.craie};font-size:22px;font-weight:bold;letter-spacing:0.08em;">${APP_NAME}</div>
      <div style="color:${C.craie2};font-size:13px;margin-top:6px;">${titre}</div>
    </div>
    <div style="background:#FFFFFF;border:1px solid ${C.bordure};border-top:0;padding:28px;font-size:15px;line-height:1.6;">
      ${corps}
      <p style="margin:28px 0 0;">Cordialement,<br><strong>L’équipe ${APP_NAME}</strong></p>
    </div>
    <p style="color:${C.discret};font-size:12px;text-align:center;margin:18px 0 0;">
      © ${new Date().getFullYear()} ${APP_NAME} · <a href="${e(APP_URL)}" style="color:${C.gris};">${e(APP_URL.replace(/^https?:\/\//, ''))}</a>
    </p>
  </div>
</body>
</html>`;
}

function bouton(lien, libelle) {
  return `<p style="text-align:center;margin:26px 0;">
    <a href="${e(lien)}" style="background:${C.orangeVif};color:${C.nuit};padding:12px 28px;text-decoration:none;border-radius:999px;display:inline-block;font-weight:bold;">${libelle}</a>
  </p>`;
}

function encadre(contenu, couleur = C.orange) {
  return `<div style="background:${C.fond};border:1px solid ${C.bordure};border-left:4px solid ${couleur};padding:16px 18px;margin:18px 0;">${contenu}</div>`;
}

function blocCode(code, legende) {
  return `<div style="border:2px dashed ${C.orange};padding:22px;text-align:center;margin:22px 0;">
    <div style="color:${C.gris};font-size:13px;text-transform:uppercase;letter-spacing:0.08em;">${legende}</div>
    <div style="font-size:36px;font-weight:bold;letter-spacing:10px;font-family:'Courier New',monospace;margin:10px 0;color:${C.ardoise};">${e(code)}</div>
    <div style="color:${C.gris};font-size:13px;">Ce code expire dans <strong>10 minutes</strong>.</div>
  </div>`;
}

function bonjour(nom) {
  return `<p style="margin:0 0 14px;">${nom ? `Bonjour ${e(nom)},` : 'Bonjour,'}</p>`;
}

// ---------------------------------------------------------------------------
// Envois
// ---------------------------------------------------------------------------

/** Code de vérification de l'adresse email (inscription). */
export function sendOTPEmail(email, otp, userName) {
  return envoyer({
    to: email,
    subject: `Code de vérification — ${APP_NAME}`,
    html: gabarit({
      titre: 'Vérification de votre adresse email',
      corps: `${bonjour(userName)}
        <p style="margin:0;">Pour finaliser votre inscription, saisissez le code ci-dessous :</p>
        ${blocCode(otp, 'Votre code de vérification')}
        <p style="color:${C.gris};font-size:13px;margin:0;">Si vous n’avez pas demandé ce code, ignorez cet email.</p>`,
    }),
    text: `Votre code de vérification ${APP_NAME} : ${otp}\nCe code expire dans 10 minutes.\nSi vous n'avez pas demandé ce code, ignorez cet email.`,
  });
}

/** Code de réinitialisation du mot de passe. */
export function sendResetCodeEmail(email, code, userName) {
  return envoyer({
    to: email,
    subject: `Code de réinitialisation du mot de passe — ${APP_NAME}`,
    html: gabarit({
      titre: 'Réinitialisation du mot de passe',
      corps: `${bonjour(userName)}
        <p style="margin:0;">Vous avez demandé à réinitialiser votre mot de passe. Saisissez ce code sur la page de réinitialisation :</p>
        ${blocCode(code, 'Votre code de réinitialisation')}
        <p style="color:${C.gris};font-size:13px;margin:0;">Si vous n’êtes pas à l’origine de cette demande, ignorez cet email : votre mot de passe actuel reste inchangé.</p>`,
    }),
    text: `Votre code de réinitialisation ${APP_NAME} : ${code}\nCe code expire dans 10 minutes.\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet email.`,
  });
}

/** Invitation à rejoindre une entreprise. */
export function sendInvitationEmail(email, entrepriseNom, roleNom, lienInvitation, invitePar, chantiers = []) {
  const blocChantiers = chantiers.length
    ? `<br><br><span style="color:${C.gris};font-size:13px;">Chantiers confiés</span><br><strong>${chantiers.map(e).join(', ')}</strong>`
    : '';
  return envoyer({
    to: email,
    expediteur: 'Invitations',
    subject: `Invitation à rejoindre ${entrepriseNom} sur ${APP_NAME}`,
    html: gabarit({
      titre: 'Invitation',
      corps: `${bonjour()}
        <p style="margin:0;"><strong>${e(invitePar)}</strong> vous invite à rejoindre <strong>${e(entrepriseNom)}</strong> sur ${APP_NAME}.</p>
        ${encadre(`<span style="color:${C.gris};font-size:13px;">Rôle attribué</span><br><strong>${e(roleNom)}</strong>${blocChantiers}`)}
        ${bouton(lienInvitation, 'Accepter l’invitation')}
        <p style="color:${C.gris};font-size:13px;margin:0 0 6px;">Ou copiez ce lien dans votre navigateur :</p>
        <p style="font-size:12px;word-break:break-all;color:${C.gris};margin:0;">${e(lienInvitation)}</p>
        <p style="color:${C.gris};font-size:13px;margin:16px 0 0;">Cette invitation expire dans 7 jours.</p>`,
    }),
    text: `${invitePar} vous invite à rejoindre ${entrepriseNom} sur ${APP_NAME} (rôle : ${roleNom}).${chantiers.length ? `\nChantiers confiés : ${chantiers.join(', ')}` : ''}\nAccepter l'invitation : ${lienInvitation}\nCette invitation expire dans 7 jours.`,
  });
}

/** Boîte de l'administration : messages du support et alertes de sécurité (EMAIL_ADMINISTRATION). */
export function adresseAdministration() {
  return process.env.EMAIL_ADMINISTRATION || 'admin@sgtec.com';
}

/** Alerte de sécurité : trop d'échecs ou de refus depuis une même source en peu de temps. */
export function sendSecurityAlertEmail({ to, source, nombre, minutes }) {
  const lien = `${APP_URL}/admin/journal`;
  return envoyer({
    to,
    expediteur: 'Sécurité',
    subject: `Alerte de sécurité : activité suspecte (${source}) — ${APP_NAME}`,
    html: gabarit({
      titre: 'Alerte de sécurité',
      corps: `${encadre(`<p style="margin:0;"><strong>${e(nombre)} événements suspects</strong> en ${e(minutes)} minutes
          depuis la même source : <strong>${e(source)}</strong>.</p>
          <p style="margin:8px 0 0;color:${C.gris};">Connexions échouées, accès refusés ou limites de tentatives atteintes.</p>`, C.rouge)}
        <p style="margin:0;">Consultez le journal de sécurité pour voir le détail. Si l’activité vise un compte,
          vous pouvez le bloquer depuis la page Utilisateurs. Pas d’autre alerte pour cette source pendant une heure.</p>
        ${bouton(lien, 'Ouvrir le journal de sécurité')}`,
    }),
    text: `Alerte de sécurité : ${nombre} événements suspects en ${minutes} minutes depuis ${source}.\n\nJournal : ${lien}`,
  });
}

/** Prévient l'administration qu'un utilisateur a écrit au support. */
export function sendMessageNotificationEmail(adminEmail, userName, userEmail, sujet, contenu) {
  return envoyer({
    to: adminEmail,
    expediteur: 'Notifications',
    subject: `Nouveau message de ${userName} — ${APP_NAME}`,
    html: gabarit({
      titre: 'Nouveau message reçu',
      corps: `<p style="margin:0;"><strong>De :</strong> ${e(userName)} (${e(userEmail)})</p>
        <p style="margin:6px 0 0;"><strong>Sujet :</strong> ${e(sujet)}</p>
        ${encadre(`<p style="margin:0;white-space:pre-wrap;">${e(contenu)}</p>`)}
        ${bouton(`${APP_URL}/admin/messages`, 'Voir le message')}`,
    }),
    text: `Nouveau message de ${userName} (${userEmail})\nSujet : ${sujet}\n\n${contenu}\n\n${APP_URL}/admin/messages`,
  });
}

/** Réponse de l'administration à un message du support. */
export function sendMessageReplyEmail({ to, nomDestinataire, sujet, reponse }) {
  return envoyer({
    to,
    subject: `Re: ${sujet || 'Votre message'} — ${APP_NAME}`,
    html: gabarit({
      titre: 'Réponse du support',
      corps: `${bonjour(nomDestinataire)}
        <p style="margin:0;">Nous avons bien reçu votre message. Voici notre réponse :</p>
        ${sujet ? `<p style="color:${C.gris};font-size:13px;margin:18px 0 0;"><strong>Concernant :</strong> ${e(sujet)}</p>` : ''}
        ${encadre(`<p style="margin:0;white-space:pre-wrap;">${e(reponse)}</p>`)}
        <p style="margin:0;">Pour toute autre question, répondez simplement à cet email.</p>`,
    }),
    text: `${nomDestinataire ? `Bonjour ${nomDestinataire},` : 'Bonjour,'}\n\n${reponse}\n\nL'équipe ${APP_NAME}`,
  });
}

/**
 * Décision sur un rapport (validé ou rejeté), envoyée à son auteur.
 * `numeroRapport` (rapport d'inspection) ou `periode` (rapport de chantier) ; `chemin` : page du rapport.
 */
export function sendReportDecisionEmail({
  to, nomDestinataire, nomChantier, numeroRapport, periode, valide, commentaire, validateur, chemin = '/dashboard',
}) {
  const couleur = valide ? C.vert : C.rouge;
  const decision = valide ? 'validé' : 'rejeté';
  const lien = `${APP_URL}${chemin}`;
  return envoyer({
    to,
    expediteur: 'Notifications',
    subject: `Rapport ${numeroRapport || ''} ${decision} — ${APP_NAME}`.replace(/\s+/g, ' '),
    html: gabarit({
      titre: `Rapport ${decision}`,
      corps: `${bonjour(nomDestinataire)}
        ${encadre(`<p style="margin:0 0 8px;color:${couleur};font-weight:bold;font-size:17px;">Rapport ${decision}</p>
          <p style="margin:0;color:${C.gris};"><strong>Chantier :</strong> ${e(nomChantier)}</p>
          ${numeroRapport ? `<p style="margin:4px 0 0;color:${C.gris};"><strong>N° de rapport :</strong> ${e(numeroRapport)}</p>` : ''}
          ${periode ? `<p style="margin:4px 0 0;color:${C.gris};"><strong>Période :</strong> ${e(periode)}</p>` : ''}
          ${validateur ? `<p style="margin:4px 0 0;color:${C.gris};"><strong>Par :</strong> ${e(validateur)}</p>` : ''}
          ${commentaire ? `<p style="margin:14px 0 4px;"><strong>Commentaire :</strong></p>
          <p style="margin:0;color:${C.gris};white-space:pre-wrap;">${e(commentaire)}</p>` : ''}`, couleur)}
        ${bouton(lien, 'Voir le rapport')}
        <p style="color:${C.discret};font-size:12px;margin:0;">Ceci est un email automatique, merci de ne pas y répondre.</p>`,
    }),
    text: `Votre rapport ${numeroRapport || ''} (${nomChantier || ''}${periode ? `, ${periode}` : ''}) a été ${decision}${validateur ? ` par ${validateur}` : ''}.${commentaire ? `\nCommentaire : ${commentaire}` : ''}\n${lien}`,
  });
}

/**
 * Rapport soumis : prévient un membre qui peut le valider (chef affecté au chantier, admin de l'entreprise).
 * `periode` (rapport de chantier) ou `numeroRapport` (rapport d'inspection).
 */
export function sendRapportAValiderEmail({ to, nomDestinataire, nomChantier, periode, numeroRapport, auteur, chemin }) {
  const lien = `${APP_URL}${chemin}`;
  const nature = numeroRapport ? 'un rapport d’inspection' : 'un rapport de chantier';
  const detail = numeroRapport ? ['N° de rapport', numeroRapport] : ['Période', periode];
  return envoyer({
    to,
    expediteur: 'Notifications',
    subject: `Rapport à valider : ${nomChantier} — ${APP_NAME}`,
    html: gabarit({
      titre: 'Rapport à valider',
      corps: `${bonjour(nomDestinataire)}
        <p style="margin:0;"><strong>${e(auteur)}</strong> a soumis ${nature} à votre validation.</p>
        ${encadre(`<p style="margin:0;color:${C.gris};"><strong>Chantier :</strong> ${e(nomChantier)}</p>
          <p style="margin:4px 0 0;color:${C.gris};"><strong>${detail[0]} :</strong> ${e(detail[1])}</p>`)}
        ${bouton(lien, 'Voir le rapport')}
        <p style="color:${C.discret};font-size:12px;margin:0;">Ceci est un email automatique, merci de ne pas y répondre.</p>`,
    }),
    text: `${auteur} a soumis ${nature.replace('’', "'")} à votre validation.\nChantier : ${nomChantier}\n${detail[0]} : ${detail[1]}\n${lien}`,
  });
}
