'use client';

import { use, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn, signOut, useSession } from 'next-auth/react';
import { UserCheck, AlertTriangle, CheckCircle2, HardHat } from 'lucide-react';
import { homeUrlFor, connexionPuisRetour } from '../../../../lib/auth-redirect';
import { libelleRole } from '../../../../lib/droits';
import { AuthShell, Alerte, Champ, ChampMotDePasse, erreurMotDePasse, AIDE_MOT_DE_PASSE } from '../../components/auth/AuthKit';

function Carte({ Icone, ton, titre, children }) {
  return (
    <div className="rounded-xl border border-app-border bg-app-surface p-6">
      <Icone className={`w-8 h-8 mb-4 ${ton}`} aria-hidden="true" />
      <h2 className="text-xl font-semibold tracking-[-0.01em]">{titre}</h2>
      <div className="mt-2 text-[15px] text-app-muted leading-relaxed">{children}</div>
    </div>
  );
}

export default function InvitationPage({ params: paramsPromise }) {
  const { code } = use(paramsPromise);
  const router = useRouter();
  const { data: session, status, update } = useSession();

  const [invitation, setInvitation] = useState(null);
  const [loadingInv, setLoadingInv] = useState(true);
  const [invError, setInvError]     = useState('');

  const [nom, setNom]                   = useState('');
  const [prenom, setPrenom]             = useState('');
  const [password, setPassword]         = useState('');
  const [passwordConf, setPasswordConf] = useState('');
  const [erreurs, setErreurs]           = useState({});
  const [submitting, setSubmitting]     = useState(false);
  const [formError, setFormError]       = useState('');
  const [success, setSuccess]           = useState(false);

  const fetchInvitation = useCallback(async () => {
    setLoadingInv(true);
    setInvError('');
    try {
      const res  = await fetch(`/api/invitations/${encodeURIComponent(code)}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Invitation introuvable');
      setInvitation(json.data);
    } catch (err) {
      setInvError(err.message);
    } finally {
      setLoadingInv(false);
    }
  }, [code]);

  useEffect(() => { fetchInvitation(); }, [fetchInvitation]);

  const accepter = async (corps) => {
    const res  = await fetch(`/api/invitations/${encodeURIComponent(code)}`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(corps),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) throw new Error(json.error?.message || 'Une erreur est survenue.');
  };

  const handleAccepterConnecte = async () => {
    setSubmitting(true);
    setFormError('');
    try {
      await accepter({ compte_existant: true });
      setSuccess(true);
      // Relit le compte en base : la session prend la nouvelle entreprise tout de suite
      const nouvelle = await update();
      router.push(homeUrlFor(nouvelle?.user));
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreerCompte = async (e) => {
    e.preventDefault();
    setFormError('');
    const err = {};
    if (!prenom.trim()) err.prenom = 'Indiquez votre prénom.';
    if (!nom.trim()) err.nom = 'Indiquez votre nom.';
    const erreurMdp = erreurMotDePasse(password);
    if (erreurMdp) err.password = erreurMdp;
    else if (password !== passwordConf) err.passwordConf = 'Les deux mots de passe ne correspondent pas.';
    setErreurs(err);
    if (Object.keys(err).length) return;

    setSubmitting(true);
    try {
      await accepter({ nom, prenom, email: invitation.email, mot_de_passe: password });
      setSuccess(true);
      const result = await signIn('credentials', { email: invitation.email, password, redirect: false });
      if (result?.ok) {
        const s = await fetch('/api/auth/session').then(r => r.json());
        router.push(homeUrlFor(s?.user));
      } else {
        router.push('/?login=true');
      }
    } catch (err) {
      setFormError(err.message);
      setSuccess(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingInv) {
    return (
      <AuthShell surtitre="Invitation" titre="Vérification de l'invitation…">
        <div className="h-24 rounded-xl border border-app-border bg-app-subtle animate-pulse" />
      </AuthShell>
    );
  }

  if (invError) {
    return (
      <AuthShell surtitre="Invitation" titre="Invitation invalide">
        <Carte Icone={AlertTriangle} ton="text-app-danger" titre="Ce lien ne fonctionne plus">
          {invError}. Demandez à la personne qui vous a invité de vous envoyer une nouvelle invitation.
        </Carte>
        <Link href="/" className="btn btn-soft w-full h-12 text-base mt-6">Retour à l’accueil</Link>
      </AuthShell>
    );
  }

  // Connexion avec un compte existant : la fenêtre de connexion ramène ici
  const lienConnexion = connexionPuisRetour(`/invitation/${code}`);
  const roleLabel = libelleRole(invitation.role_nom);
  const chantiers = invitation.chantiers || [];
  const emailSession = session?.user?.email?.toLowerCase();
  const bonCompte = emailSession && emailSession === invitation.email.toLowerCase();

  return (
    <AuthShell
      surtitre="Invitation"
      titre={<>Rejoignez <span className="text-app-accent-text">{invitation.entreprise_nom}</span></>}
      intro={<>Vous êtes invité comme <strong className="font-semibold text-app-text">{roleLabel}</strong>, à l’adresse <strong className="font-semibold text-app-text break-all">{invitation.email}</strong>.</>}
    >
      {success ? (
        <Carte Icone={CheckCircle2} ton="text-app-success" titre="Bienvenue dans l'équipe">
          Vous avez rejoint {invitation.entreprise_nom}. Ouverture de votre espace…
        </Carte>
      ) : (
        <div className="space-y-6">
          <Alerte>{formError}</Alerte>

          {chantiers.length > 0 && (
            <div className="rounded-xl border border-app-border px-5 py-4">
              <p className="font-data text-xs uppercase tracking-[0.12em] text-app-faint">
                {chantiers.length > 1 ? 'Chantiers qui vous sont confiés' : 'Chantier qui vous est confié'}
              </p>
              <ul className="mt-2 space-y-1">
                {chantiers.map((nom) => (
                  <li key={nom} className="flex items-center gap-2 text-[15px] font-semibold text-app-text">
                    <HardHat className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />{nom}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {status === 'loading' && <div className="h-24 rounded-xl border border-app-border bg-app-subtle animate-pulse" />}

          {status === 'authenticated' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-app-border bg-app-subtle px-5 py-4">
                <p className="font-data text-xs uppercase tracking-[0.12em] text-app-faint">Connecté en tant que</p>
                <p className="mt-1 text-[17px] font-semibold break-all">{session.user.email}</p>
              </div>
              {bonCompte ? (
                <button type="button" onClick={handleAccepterConnecte} disabled={submitting} className="btn btn-primary w-full h-12 text-base">
                  <UserCheck className="w-5 h-5" aria-hidden="true" />
                  {submitting ? 'Acceptation…' : "Accepter l'invitation"}
                </button>
              ) : (
                <Alerte
                  ton="info"
                  action={(
                    <button type="button" onClick={() => signOut({ callbackUrl: lienConnexion })} className="btn btn-soft">
                      Se déconnecter et changer de compte
                    </button>
                  )}
                >
                  Cette invitation est destinée à {invitation.email} : connectez-vous avec ce compte pour l’accepter.
                </Alerte>
              )}
            </div>
          )}

          {status === 'unauthenticated' && (
            <form onSubmit={handleCreerCompte} className="space-y-5" noValidate>
              <p className="text-[15px] text-app-muted">Créez votre compte pour rejoindre l’équipe.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <Champ id="inv-prenom" label="Prénom" value={prenom} onChange={e => setPrenom(e.target.value)}
                  required autoComplete="given-name" erreur={erreurs.prenom} />
                <Champ id="inv-nom" label="Nom" value={nom} onChange={e => setNom(e.target.value)}
                  required autoComplete="family-name" erreur={erreurs.nom} />
              </div>
              <Champ id="inv-email" label="Email" type="email" value={invitation.email} readOnly
                className="[&_input]:bg-app-subtle [&_input]:text-app-muted" aide="L'adresse de l'invitation ne peut pas être modifiée." />
              <ChampMotDePasse id="inv-mdp" label="Mot de passe" value={password} onChange={e => setPassword(e.target.value)}
                required autoComplete="new-password" jauge aide={AIDE_MOT_DE_PASSE} erreur={erreurs.password} />
              <ChampMotDePasse id="inv-mdp2" label="Confirmer le mot de passe" value={passwordConf} onChange={e => setPasswordConf(e.target.value)}
                required autoComplete="new-password" erreur={erreurs.passwordConf} />
              <button type="submit" disabled={submitting} className="btn btn-primary w-full h-12 text-base">
                {submitting ? 'Création du compte…' : 'Créer mon compte et rejoindre'}
              </button>
              <p className="text-[15px] text-app-muted">
                Vous avez déjà un compte avec cette adresse ? <Link href={lienConnexion} className="font-semibold text-app-accent-text hover:underline">Connectez-vous</Link> : vous reviendrez ici pour accepter.
              </p>
            </form>
          )}
        </div>
      )}
    </AuthShell>
  );
}
