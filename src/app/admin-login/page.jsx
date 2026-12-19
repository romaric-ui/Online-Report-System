'use client';

import { useState, useEffect } from 'react';
import { signIn, signOut, useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { AuthShell, Alerte, Champ, ChampMotDePasse, useAttente } from '../components/auth/AuthKit';
import { lireErreurConnexion, messageAttente } from '../../../lib/erreur-connexion';

const ERREURS = {
  CredentialsSignin: 'Email ou mot de passe incorrect.',
  ACCOUNT_BLOCKED: 'Ce compte est bloqué.',
  RATE_LIMITED: messageAttente(null),
};

export default function AdminLoginPage() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);
  // Limite de tentatives atteinte : temps restant affiché en direct
  const attente = useAttente();

  // Déjà connecté en admin → rediriger directement
  useEffect(() => {
    if (status === 'authenticated' && session?.user?.role === 'admin') {
      router.replace('/admin/dashboard');
    }
  }, [status, session, router]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    attente.arreter();
    setLoading(true);

    try {
      const result = await signIn('credentials', { redirect: false, email, password });
      if (!result?.ok) {
        const { code, secondes } = lireErreurConnexion(result?.error);
        if (code === 'RATE_LIMITED' && secondes) {
          setError('Vous pouvez réessayer.');
          attente.demarrer(secondes);
          return;
        }
        setError(ERREURS[code] || 'Une erreur est survenue. Réessayez.');
        return;
      }

      const data = await fetch('/api/auth/session').then(r => r.json());
      if (data?.user?.role === 'admin') {
        router.push('/admin/dashboard');
      } else {
        setError("Accès refusé : ce compte n'est pas administrateur.");
        await signOut({ redirect: false });
      }
    } catch {
      setError('Une erreur est survenue. Réessayez.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      surtitre="Administration"
      titre="Back-office PROJECTRA"
      intro="Accès réservé aux administrateurs de la plateforme."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <Alerte ton={error === 'Vous pouvez réessayer.' && !attente.enCours ? 'info' : 'erreur'}>
          {attente.enCours ? messageAttente(attente.restant) : error}
        </Alerte>
        <Champ id="adm-email" label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
          required autoFocus autoComplete="email" />
        <ChampMotDePasse id="adm-mdp" label="Mot de passe" value={password} onChange={(e) => setPassword(e.target.value)}
          required autoComplete="current-password" />
        <button type="submit" disabled={loading || status === 'loading'} className="btn btn-primary w-full h-12 text-base">
          {loading ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>
    </AuthShell>
  );
}
