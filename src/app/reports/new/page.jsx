'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import ReportForm from '../../components/ReportForm';
import AppLayout from '../../components/AppLayout';
import FenetreAbonnement from '../../components/app/FenetreAbonnement';
import { Alerte, Chargement } from '../../components/app/AppKit';
import { Zap } from 'lucide-react';

const AVANTAGES_PRO = [
  'Rapports d’inspection illimités',
  'Personnalisation complète (logo, couleurs)',
  'Modèles de rapports professionnels',
  'Export PDF haute qualité',
  'Historique complet',
  'Assistance prioritaire',
];

export default function NewReportPage() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [limiteInfo, setLimiteInfo] = useState(null);
  const [showPaywall, setShowPaywall] = useState(false);
  const [pendingFormData, setPendingFormData] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (status === 'loading') return;
    if (status === 'unauthenticated') { router.push('/'); return; }
    if (session?.user?.role === 'admin') { router.push('/admin/dashboard'); return; }
    if (!session?.user?.entrepriseId) fetchLimite();
  }, [session, status, router]);

  const fetchLimite = async () => {
    try {
      const res = await fetch('/api/reports/check-limite');
      const json = await res.json();
      if (json.success) setLimiteInfo(json.data);
    } catch {}
  };

  const addReport = async (formData) => {
    // Vérifier la limite avant de soumettre
    if (!session?.user?.entrepriseId && limiteInfo?.limite_atteinte) {
      setPendingFormData(formData);
      setShowPaywall(true);
      return;
    }

    await submitReport(formData);
  };

  const submitReport = async (formData) => {
    setSaving(true);
    setError('');
    try {
      const payload = {
        numero_affaire:    formData.noAffaire       || '',
        numero_rapport:    formData.noRapport        || '',
        nom_chantier:      formData.proprietaire     || '',
        adresse_chantier:  formData.adresseOuvrage   || null,
        date_visite:       formData.dateIntervention || null,
        phase:             formData.phase            || null,
        equipe_presente:   formData.intervenants?.length
                             ? formData.intervenants
                             : (formData.intervenant ? [formData.intervenant] : null),
        objectifs_limites: formData.objectifLimites  || null,
        deroulement:       formData.deroulementVisite || null,
        investigation:     formData.investigationPoints?.length ? formData.investigationPoints : null,
        autres_points:     formData.autresPoints?.length        ? formData.autresPoints        : null,
        conclusion:        formData.conclusion       || null,
        photo_couverture:  formData.coverImage       || null,
      };

      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.status === 402) {
        setPendingFormData(formData);
        setShowPaywall(true);
        return;
      }

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Erreur lors de la création du rapport');
      }

      router.push('/dashboard');
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  };

  if (status === 'loading' || !session) {
    return <AppLayout><Chargement /></AppLayout>;
  }

  const restants = Math.max(0, 1 - (limiteInfo?.nb_rapports || 0));

  return (
    <AppLayout>
      {/* Bannière plan gratuit (comptes particuliers) */}
      {!session?.user?.entrepriseId && limiteInfo && !limiteInfo.is_abonne && (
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

      {(error || saving) && (
        <div className="max-w-7xl mx-auto mb-5">
          {error ? <Alerte>{error}</Alerte> : <Alerte ton="info">Enregistrement du rapport…</Alerte>}
        </div>
      )}

      <ReportForm
        addReport={addReport}
        onCancel={() => router.push('/dashboard')}
      />

      <FenetreAbonnement
        isOpen={showPaywall}
        onClose={() => { setShowPaywall(false); setPendingFormData(null); }}
        intro="Vous avez utilisé votre rapport gratuit. Abonnez-vous pour créer des rapports sans limite."
        avantages={AVANTAGES_PRO}
      />
    </AppLayout>
  );
}
