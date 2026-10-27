'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { homeUrlFor } from '../../../lib/auth-redirect';
import {
  AuthShell, Alerte, Champ, ChampMotDePasse, CodeSixChiffres, Etapes,
  erreurMotDePasse, AIDE_MOT_DE_PASSE,
} from '../components/auth/AuthKit';

const TITRES = {
  1: ['Mot de passe oublié ?', 'Indiquez votre email : nous vous enverrons un code à 6 chiffres.'],
  2: ['Saisissez votre code', null],
  3: ['Nouveau mot de passe', 'Choisissez un mot de passe que vous n\'utilisez pas ailleurs.'],
};

async function poster(url, corps) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
  return res.json().catch(() => ({}));
}

export default function ResetPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [erreurs, setErreurs] = useState({});

  const reinitialiser = () => { setError(''); setMessage(''); setErreurs({}); };

  const envoyerCode = async (e) => {
    e?.preventDefault();
    reinitialiser();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setErreurs({ email: 'Adresse email invalide.' }); return; }
    setLoading(true);
    try {
      const data = await poster('/api/auth/forgot-password', { email: email.trim() });
      if (data.success) {
        setCode('');
        setStep(2);
        setMessage('Si un compte existe pour cette adresse, un code vient de lui être envoyé.');
      } else setError(data.error || 'Une erreur est survenue.');
    } catch { setError('Erreur de connexion au serveur.'); }
    finally { setLoading(false); }
  };

  const verifierCode = async (saisi = code) => {
    reinitialiser();
    if (saisi.length !== 6) { setError('Saisissez les 6 chiffres du code.'); return; }
    setLoading(true);
    try {
      const data = await poster('/api/auth/verify-reset-code', { email: email.trim(), code: saisi });
      if (data.success) setStep(3);
      else { setError(data.error || 'Code invalide.'); setCode(''); }
    } catch { setError('Erreur de connexion au serveur.'); }
    finally { setLoading(false); }
  };

  const changerMotDePasse = async (e) => {
    e.preventDefault();
    reinitialiser();
    const erreurMdp = erreurMotDePasse(newPassword);
    if (erreurMdp) { setErreurs({ newPassword: erreurMdp }); return; }
    if (newPassword !== confirmPassword) { setErreurs({ confirmPassword: 'Les deux mots de passe ne correspondent pas.' }); return; }
    setLoading(true);
    try {
      const data = await poster('/api/auth/reset-password', { email: email.trim(), code, newPassword });
      if (!data.success) { setError(data.error || 'Une erreur est survenue.'); return; }

      setMessage('Mot de passe modifié. Connexion en cours…');
      const result = await signIn('credentials', { email: data.email, password: newPassword, redirect: false });
      if (result?.ok) {
        const session = await fetch('/api/auth/session').then(r => r.json());
        router.push(homeUrlFor(session?.user));
      } else {
        router.push('/?login=true');
      }
    } catch { setError('Erreur de connexion au serveur.'); }
    finally { setLoading(false); }
  };

  const [titre, intro] = TITRES[step];

  return (
    <AuthShell
      surtitre={`Mot de passe · ${String(step).padStart(2, '0')} / 03`}
      titre={titre}
      intro={step === 2
        ? <>Code envoyé à <strong className="font-semibold text-app-text break-all">{email.trim()}</strong>, valable 10 minutes.</>
        : intro}
      pied={<>Vous vous en souvenez ? <Link href="/?login=true" className="font-semibold text-app-accent-text hover:underline">Se connecter</Link></>}
    >
      <div className="mb-8">
        <Etapes etapes={['Email', 'Code', 'Nouveau']} active={step} />
      </div>

      <div className="space-y-4 mb-6 empty:hidden">
        <Alerte>{error}</Alerte>
        <Alerte ton="succes">{message}</Alerte>
      </div>

      {step === 1 && (
        <form onSubmit={envoyerCode} className="space-y-5" noValidate>
          <Champ id="rp-email" label="Adresse email" type="email" value={email}
            onChange={(e) => { setEmail(e.target.value); setErreurs({}); }}
            required autoFocus autoComplete="email" placeholder="vous@entreprise.com" erreur={erreurs.email} />
          <button type="submit" disabled={loading} className="btn btn-primary w-full h-12 text-base">
            {loading ? 'Envoi…' : 'Recevoir un code'}
          </button>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={(e) => { e.preventDefault(); verifierCode(); }} className="space-y-6">
          <CodeSixChiffres value={code} onChange={(v) => { setCode(v); setError(''); }} onComplete={verifierCode}
            disabled={loading} invalide={!!error} />
          <button type="submit" disabled={loading || code.length !== 6} className="btn btn-primary w-full h-12 text-base">
            {loading ? 'Vérification…' : 'Vérifier le code'}
          </button>
          <div className="flex flex-wrap justify-between gap-3 text-[15px]">
            <button type="button" onClick={() => { reinitialiser(); setStep(1); }} className="font-medium text-app-muted hover:text-app-text">
              Changer d’adresse
            </button>
            <button type="button" onClick={() => envoyerCode()} disabled={loading} className="font-semibold text-app-accent-text hover:underline disabled:opacity-50">
              Renvoyer un code
            </button>
          </div>
        </form>
      )}

      {step === 3 && (
        <form onSubmit={changerMotDePasse} className="space-y-5" noValidate>
          <ChampMotDePasse id="rp-mdp" label="Nouveau mot de passe" value={newPassword}
            onChange={(e) => { setNewPassword(e.target.value); setErreurs({}); }}
            required autoFocus autoComplete="new-password" jauge aide={AIDE_MOT_DE_PASSE} erreur={erreurs.newPassword} />
          <ChampMotDePasse id="rp-mdp2" label="Confirmer le mot de passe" value={confirmPassword}
            onChange={(e) => { setConfirmPassword(e.target.value); setErreurs({}); }}
            required autoComplete="new-password" erreur={erreurs.confirmPassword} />
          <button type="submit" disabled={loading} className="btn btn-primary w-full h-12 text-base">
            {loading ? 'Enregistrement…' : 'Enregistrer et me connecter'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
