'use client';
import { use, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FileText } from 'lucide-react';
import ReportForm from '../../../components/ReportForm';
import AppLayout from '../../../components/AppLayout';
import { Alerte, Chargement, EtatVide } from '../../../components/app/AppKit';

// Modification d'un rapport d'inspection par son auteur (même formulaire que la création).
// Rapport d'entreprise : refusée une fois validé ; après modification, il repart en validation.

export default function ModifierRapportPage({ params }) {
  const { id } = use(params);
  const router = useRouter();
  const { data: session, status } = useSession();
  const [rapport, setRapport] = useState(null);
  const [blocage, setBlocage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (status === 'unauthenticated') { router.push('/'); return; }
    if (status !== 'authenticated') return;
    fetch(`/api/reports/${id}`)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) { setBlocage('Ce rapport n’existe pas ou vous n’y avez pas accès.'); return; }
        if (Number(json.data.id_utilisateur) !== Number(session.user.id)) { setBlocage('Seul son auteur peut modifier ce rapport.'); return; }
        if (json.data.statut === 'valide') { setBlocage('Ce rapport est validé : il ne peut plus être modifié.'); return; }
        setRapport(json.data);
      })
      .catch(() => setBlocage('Impossible de charger le rapport.'));
  }, [id, status, session, router]);

  const enregistrer = async (formulaire) => {
    setError('');
    try {
      const res = await fetch(`/api/reports/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formulaire }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Le rapport n’a pas pu être enregistré.');
      router.push(`/reports/${id}`);
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  if (blocage) {
    return (
      <AppLayout>
        <EtatVide icone={FileText} titre="Modification impossible" texte={blocage}
          action={<Link href={`/reports/${id}`} className="btn btn-soft">Retour au rapport</Link>} />
      </AppLayout>
    );
  }

  if (!rapport) return <AppLayout><Chargement texte="Chargement du rapport…" /></AppLayout>;

  return (
    <AppLayout>
      {rapport.statut === 'rejete' && (
        <div className="max-w-7xl mx-auto mb-5">
          <Alerte ton="info">
            Rapport rejeté{rapport.commentaire ? ` : ${rapport.commentaire}` : ''}. Une fois enregistré, il repart en validation.
          </Alerte>
        </div>
      )}
      {error && <div className="max-w-7xl mx-auto mb-5"><Alerte>{error}</Alerte></div>}
      <ReportForm reportToEdit={rapport.formulaire} addReport={enregistrer} onCancel={() => router.push(`/reports/${id}`)} />
    </AppLayout>
  );
}
