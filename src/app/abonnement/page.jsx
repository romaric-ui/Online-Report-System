'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Check, Zap, Star, Crown, Loader2 } from 'lucide-react';
import AppLayout from '../components/AppLayout';
import Modal from '../components/Modal';
import { Alerte, Chargement, EnTetePage, Etiquette, Pastille, Progression } from '../components/app/AppKit';

// ─── Données des plans ────────────────────────────────────────────────────────

const PLANS = [
  {
    slug:        'essentiel',
    nom:         'Essentiel',
    prix_mensuel: 29,
    prix_annuel:  290,
    icon:        Zap,
    max_utilisateurs: 1,
    max_chantiers:    5,
    stockage_go:      2,
    features: [
      'Chantiers & journal de chantier',
      'Photos de chantier',
      'Tâches & suivi',
      'Rapports PDF',
      'Documents',
    ],
    highlight: false,
    badge: null,
    cta: 'Choisir ce plan',
  },
  {
    slug:        'pro',
    nom:         'Pro',
    prix_mensuel: 79,
    prix_annuel:  790,
    icon:        Star,
    max_utilisateurs: 5,
    max_chantiers:    15,
    stockage_go:      10,
    features: [
      'Tout le plan Essentiel',
      'Équipes & gestion des ouvriers',
      'Pointage & présences',
      'Matériel & équipements',
      'Budget & dépenses',
      'Chat d\'équipe',
      'Invitations membres',
    ],
    highlight: true,
    badge: 'Populaire',
    cta: 'Choisir ce plan',
  },
  {
    slug:        'enterprise',
    nom:         'Enterprise',
    prix_mensuel: null,
    prix_annuel:  null,
    icon:        Crown,
    max_utilisateurs: null,
    max_chantiers:    null,
    stockage_go:      100,
    features: [
      'Tout le plan Pro',
      'Utilisateurs illimités',
      'Chantiers illimités',
      'Gantt & chemin critique',
      'Module HSE complet',
      'API dédiée',
      'Support prioritaire',
    ],
    highlight: false,
    badge: null,
    cta: 'Nous contacter',
  },
];

// ─── Constantes ───────────────────────────────────────────────────────────────

const STATUT_ABONNEMENT = {
  essai:  { label: 'Essai gratuit', ton: 'cours' },
  actif:  { label: 'Actif',         ton: 'ok' },
  expire: { label: 'Expiré',        ton: 'alerte' },
  annule: { label: 'Annulé',        ton: 'neutre' },
  impaye: { label: 'Impayé',        ton: 'alerte' },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function daysLeft(dateStr) {
  if (!dateStr) return 0;
  return Math.max(0, Math.ceil((new Date(dateStr) - new Date()) / 86400000));
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

// ─── Inner page (needs useSearchParams → wrapped in Suspense) ────────────────

function AbonnementInner() {
  const router            = useRouter();
  const searchParams      = useSearchParams();
  const { status }        = useSession();

  const [abonnement, setAbonnement]       = useState(null);
  const [loading, setLoading]             = useState(true);
  const [annual, setAnnual]               = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(null); // slug en cours
  const [checkoutError, setCheckoutError] = useState('');
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);

  const successParam  = searchParams.get('success');
  const canceledParam = searchParams.get('canceled');

  useEffect(() => {
    if (status === 'loading') return;
    if (status === 'unauthenticated') { router.push('/'); return; }
    loadAbonnement();
  }, [status]);

  const loadAbonnement = async () => {
    setLoading(true);
    try {
      const res  = await fetch('/api/abonnement');
      const json = await res.json();
      if (json.success) setAbonnement(json.data);
    } finally {
      setLoading(false);
    }
  };

  // ── Checkout Stripe ────────────────────────────────────────────────────────

  const handleChoosePlan = async (plan) => {
    if (plan.cta === 'Nous contacter') {
      window.location.href = 'mailto:contact@projectra.com?subject=Plan Enterprise PROJECTRA';
      return;
    }
    setCheckoutError('');
    setCheckoutLoading(plan.slug);
    try {
      const res  = await fetch('/api/stripe/checkout', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ planSlug: plan.slug, periode: annual ? 'annuel' : 'mensuel' }),
      });
      const json = await res.json();
      if (!res.ok || !json.data?.url) throw new Error(json.error?.message || 'Erreur Stripe');
      window.location.href = json.data.url;
    } catch (err) {
      setCheckoutError(err.message);
      setCheckoutLoading(null);
    }
  };

  // ── Annulation ────────────────────────────────────────────────────────────

  const handleCancel = async () => {
    setCancelLoading(true);
    try {
      const res  = await fetch('/api/stripe/cancel', { method: 'POST' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur');
      setShowCancelConfirm(false);
      await loadAbonnement();
    } catch (err) {
      setCheckoutError(err.message);
    } finally {
      setCancelLoading(false);
    }
  };

  const currentSlug = abonnement?.slug || null;
  const essaiJours  = abonnement?.statut === 'essai' ? daysLeft(abonnement.date_essai_fin) : 0;
  const essaiPct    = Math.max(0, Math.round((essaiJours / 7) * 100));
  const expire      = ['expire', 'impaye'].includes(abonnement?.statut);
  const st          = STATUT_ABONNEMENT[abonnement?.statut];

  return (
    <div className="max-w-5xl mx-auto">
      <EnTetePage niveau="h1" titre="Gérer l’abonnement" description="Choisissez le plan adapté à votre activité." />

      {/* ── Bandeaux retour Stripe ── */}
      <div className="space-y-3 mb-6 empty:hidden">
        {successParam === 'true' && <Alerte ton="succes">Paiement confirmé. Votre abonnement est maintenant actif.</Alerte>}
        {canceledParam === 'true' && <Alerte ton="info">Paiement annulé. Vous pouvez choisir un plan à tout moment.</Alerte>}
        {checkoutError && <Alerte>{checkoutError}</Alerte>}
      </div>

      {/* ── Abonnement actuel ── */}
      {loading ? (
        <Chargement texte="Chargement de l’abonnement…" />
      ) : abonnement && (
        <section className={`bg-app-surface rounded-xl border p-5 mb-8 ${expire ? 'border-app-danger' : 'border-app-border'}`}>
          {expire && (
            <div className="mb-4"><Alerte>Votre abonnement a expiré. Choisissez un plan pour continuer.</Alerte></div>
          )}

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex-1 min-w-0">
              <p className="font-data text-[12px] uppercase tracking-[0.08em] text-app-faint mb-1">Plan actuel</p>
              <div className="flex flex-wrap items-center gap-3 mb-1">
                <h2 className="text-xl font-semibold tracking-[-0.01em] text-app-text">{abonnement.plan_nom || '—'}</h2>
                <Pastille ton={st?.ton}>{st?.label ?? abonnement.statut}</Pastille>
              </div>
              <p className="text-[15px] text-app-muted">
                {abonnement.statut === 'essai'
                  ? `Essai jusqu’au ${fmtDate(abonnement.date_essai_fin)}`
                  : abonnement.prochaine_facture
                    ? `Prochain renouvellement le ${fmtDate(abonnement.prochaine_facture)}`
                    : abonnement.date_fin
                      ? `Valide jusqu’au ${fmtDate(abonnement.date_fin)}`
                      : `Depuis le ${fmtDate(abonnement.date_debut)}`}
                {abonnement.periode && abonnement.statut === 'actif' && ` · Facturation ${abonnement.periode}`}
              </p>
            </div>

            {abonnement.statut === 'essai' && (
              <div className="w-full sm:w-64">
                <p className="flex justify-between text-[13px] text-app-muted mb-1">
                  <span>Essai gratuit</span>
                  <span className="font-semibold text-app-accent-text">{essaiJours} jour{essaiJours !== 1 ? 's' : ''} restant{essaiJours !== 1 ? 's' : ''}</span>
                </p>
                <Progression valeur={essaiPct} label="Jours d’essai restants" />
              </div>
            )}
          </div>
        </section>
      )}

      {/* ── Bascule mensuel / annuel ── */}
      <div className="flex justify-center mb-8">
        <div role="group" aria-label="Période de facturation" className="inline-flex items-center gap-1 rounded-lg border border-app-border bg-app-subtle p-1">
          {[{ v: false, label: 'Mensuel' }, { v: true, label: 'Annuel' }].map(({ v, label }) => (
            <button
              key={label}
              type="button"
              onClick={() => setAnnual(v)}
              aria-pressed={annual === v}
              className={`h-10 px-4 rounded-md text-[15px] font-semibold flex items-center gap-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent ${annual === v ? 'bg-app-surface text-app-text border border-app-border' : 'text-app-muted hover:text-app-text'}`}
            >
              {label}
              {v && <Pastille ton="ok">2 mois offerts</Pastille>}
            </button>
          ))}
        </div>
      </div>

      {/* ── Cartes des plans ── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        {PLANS.map(plan => {
          const isCurrent = currentSlug === plan.slug;
          const isLoading = checkoutLoading === plan.slug;
          const Icon = plan.icon;
          const prix = annual ? plan.prix_annuel : plan.prix_mensuel;
          const marque = isCurrent || plan.highlight;

          return (
            <div
              key={plan.slug}
              className={`relative rounded-xl p-5 flex flex-col bg-app-surface border ${marque ? 'border-app-accent' : 'border-app-border'}`}
            >
              {(isCurrent || plan.badge) && (
                <span className="absolute -top-3 left-5">
                  <Pastille ton={isCurrent ? 'ok' : 'cours'}>{isCurrent ? 'Plan actuel' : plan.badge}</Pastille>
                </span>
              )}

              <div className="flex items-center gap-3 mb-4">
                <span className="w-10 h-10 rounded-lg border border-app-border bg-app-subtle flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5 text-app-faint" aria-hidden="true" />
                </span>
                <h2 className="text-lg font-semibold text-app-text">{plan.nom}</h2>
              </div>

              <div className="mb-5">
                {prix !== null ? (
                  <>
                    <p className="flex items-baseline gap-1">
                      {annual && plan.prix_mensuel && (
                        <span className="text-[15px] text-app-faint line-through mr-1">{plan.prix_mensuel * 12}&nbsp;€</span>
                      )}
                      <span className="text-3xl font-semibold tracking-[-0.02em] text-app-text">{prix}&nbsp;€</span>
                      <span className="text-[15px] text-app-muted ml-1">{annual ? 'par an' : 'par mois'}</span>
                    </p>
                    {annual && (
                      <p className="text-[13px] text-app-success mt-1 font-semibold">
                        Soit {Math.round(prix / 12)}&nbsp;€ par mois, 2 mois offerts
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-2xl font-semibold text-app-text">Sur devis</p>
                )}
              </div>

              <div className="flex flex-wrap gap-2 mb-5">
                {plan.max_utilisateurs !== null && (
                  <Etiquette>{plan.max_utilisateurs === 999 ? '∞' : plan.max_utilisateurs} utilisateur{plan.max_utilisateurs > 1 ? 's' : ''}</Etiquette>
                )}
                {plan.max_chantiers !== null && (
                  <Etiquette>{plan.max_chantiers === 999 ? '∞' : plan.max_chantiers} chantiers</Etiquette>
                )}
                <Etiquette>{plan.stockage_go} Go</Etiquette>
              </div>

              <ul className="space-y-2.5 mb-6 flex-1">
                {plan.features.map((f, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-[15px] text-app-text">
                    <Check className="w-4 h-4 mt-0.5 shrink-0 text-app-success" aria-hidden="true" />
                    {f}
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => handleChoosePlan(plan)}
                disabled={isCurrent || !!checkoutLoading}
                className={`w-full disabled:opacity-60 ${plan.highlight && !isCurrent ? 'btn btn-primary' : 'btn btn-soft'}`}
              >
                {isLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {isCurrent ? 'Plan actuel' : isLoading ? 'Redirection…' : plan.cta}
              </button>
            </div>
          );
        })}
      </div>

      <p className="text-center text-[15px] text-app-muted mb-8">
        Essai gratuit de 7 jours inclus. Carte bancaire requise à l’activation.
        Résiliable à tout moment.
      </p>

      {/* ── Annuler l'abonnement ── */}
      {abonnement?.statut === 'actif' && abonnement?.stripe_subscription_id && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => setShowCancelConfirm(true)}
            className="text-[15px] text-app-muted hover:text-app-danger underline underline-offset-2 transition-colors"
          >
            Annuler mon abonnement
          </button>
        </div>
      )}

      <Modal isOpen={showCancelConfirm} onClose={() => !cancelLoading && setShowCancelConfirm(false)} title="Annuler l’abonnement" size="sm">
        <p className="text-[15px] text-app-text">
          Votre accès restera actif jusqu’à la fin de la période payée.
        </p>
        <div className="flex justify-end gap-3 mt-6">
          <button type="button" onClick={() => setShowCancelConfirm(false)} disabled={cancelLoading} className="btn btn-soft">Garder</button>
          <button type="button" onClick={handleCancel} disabled={cancelLoading} className="btn btn-danger">
            {cancelLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {cancelLoading ? 'Annulation…' : 'Confirmer l’annulation'}
          </button>
        </div>
      </Modal>
    </div>
  );
}

// ─── Export avec Suspense (requis pour useSearchParams) ───────────────────────

export default function AbonnementPage() {
  return (
    <AppLayout>
      <Suspense fallback={<Chargement />}>
        <AbonnementInner />
      </Suspense>
    </AppLayout>
  );
}
