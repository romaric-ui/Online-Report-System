'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import ReportForm from '../../components/ReportForm';
import AppLayout from '../../components/AppLayout';
import FenetreAbonnement from '../../components/app/FenetreAbonnement';
import { Alerte, Champ, Chargement } from '../../components/app/AppKit';
import { Zap } from 'lucide-react';

// Nouveau rapport d'inspection. Compte particulier : limite du plan gratuit, pas de validation.
// Membre d'une entreprise : rattaché à un chantier (?chantier=ID), soumis à la validation d'un chef affecté ou de l'admin.

const AVANTAGES_PRO = [
  'Rapports d’inspection illimités',
  'Personnalisation complète (logo, couleurs)',
  'Modèles de rapports professionnels',
  'Export PDF haute qualité',
  'Historique complet',
  'Assistance prioritaire',
];

function NouveauRapport() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const [limiteInfo, setLimiteInfo] = useState(null);
  const [showPaywall, setShowPaywall] = useState(false);
  const [chantiers, setChantiers] = useState(null);
  const [chantierId, setChantierId] = useState(searchParams.get('chantier') || '');
  const [error, setError] = useState('');

  const membre = Boolean(session?.user?.entrepriseId);

  useEffect(() => {
    if (status === 'loading') return;
    if (status === 'unauthenticated') { router.push('/'); return; }
    if (session?.user?.role === 'admin') { router.push('/admin/dashboard'); return; }
    if (!session?.user?.entrepriseId) {
      fetch('/api/reports/check-limite')
        .then((r) => r.json())
        .then((json) => { if (json.success) setLimiteInfo(json.data); })
        .catch(() => {});
      return;
    }
    fetch('/api/chantiers?limit=200')
      .then((r) => r.json())
      .then((json) => setChantiers(json.success ? json.data.data || [] : []))
      .catch(() => setChantiers([]));
  }, [session, status, router]);

  // Retour à l'onglet Rapports du chantier d'origine : son adresse porte le numéro du chantier, pas l'identifiant
  const numeroOrigine = chantiers.find((c) => String(c.id_chantier) === searchParams.get('chantier'))?.numero;
  const retour = () => router.push(numeroOrigine ? `/chantiers/${numeroOrigine}/rapport-auto` : '/dashboard');

  const addReport = async (formulaire) => {
    if (!membre && limiteInfo?.limite_atteinte) { setShowPaywall(true); return; }
    if (membre && !chantierId) {
      setError('Choisissez le chantier du rapport.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setError('');
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formulaire, id_chantier: membre ? Number(chantierId) : undefined }),
      });
      if (res.status === 402) { setShowPaywall(true); return; }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de la création du rapport');
      router.push(`/reports/${json.data.id_rapport}`);
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  if (status === 'loading' || !session || (membre && chantiers === null)) {
    return <AppLayout><Chargement /></AppLayout>;
  }

  const restants = Math.max(0, 1 - (limiteInfo?.nb_rapports || 0));

  return (
    <AppLayout>
      {/* Bannière plan gratuit (comptes particuliers) */}
      {!membre && limiteInfo && !limiteInfo.is_abonne && (
        <div className="max-w-7xl mx-auto mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-app-border bg-app-accent-soft px-5 py-3">
          <p className="flex items-center gap-3 text-[15px] font-medium text-app-text">
            <Zap className="w-5 h-5 shrink-0 text-app-accent-text" aria-hidden="true" />
            {limiteInfo.limite_atteinte
              ? 'Limite gratuite atteinte : passez au Pro pour continuer.'
              : `Plan gratuit : ${restants} rapport gratuit restant.`}
          </p>
          <button type="button" onClick={() => setShowPaywall(true)} className="btn btn-primary shrink-0">Passer au Pro</button>
        </div>
      )}

      {membre && (
        <div className="max-w-7xl mx-auto mb-5 rounded-2xl border border-app-border bg-app-surface p-5">
          {chantiers.length === 0 ? (
            <Alerte ton="info">Aucun chantier disponible : un rapport d’inspection est rattaché à un chantier.</Alerte>
          ) : (
            <Champ label="Chantier *" htmlFor="rapport-chantier"
              aide="Le rapport sera soumis à la validation d’un chef affecté à ce chantier ou de l’administrateur.">
              <select id="rapport-chantier" value={chantierId} onChange={(e) => { setChantierId(e.target.value); setError(''); }}
                className="select-neu">
                <option value="">Choisir un chantier…</option>
                {chantiers.map((c) => <option key={c.id_chantier} value={c.id_chantier}>{c.nom}</option>)}
              </select>
            </Champ>
          )}
        </div>
      )}

      {error && <div className="max-w-7xl mx-auto mb-5"><Alerte>{error}</Alerte></div>}

      <ReportForm addReport={addReport} onCancel={retour} />

      <FenetreAbonnement
        isOpen={showPaywall}
        onClose={() => setShowPaywall(false)}
        intro="Vous avez utilisé votre rapport gratuit. Abonnez-vous pour créer des rapports sans limite."
        avantages={AVANTAGES_PRO}
      />
    </AppLayout>
  );
}

export default function NewReportPage() {
  return (
    <Suspense fallback={<AppLayout><Chargement /></AppLayout>}>
      <NouveauRapport />
    </Suspense>
  );
}
