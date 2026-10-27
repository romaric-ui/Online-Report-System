'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ArrowLeft, ArrowRight } from 'lucide-react';
import { AuthShell } from '../components/auth/AuthKit';

const OFFRES = [
  {
    id: 'pro',
    nom: 'Plan Pro',
    prix: '9 €',
    resume: "Rapports d'inspection illimités",
    points: ['Rapports illimités', 'Logo personnalisé', 'Modèles professionnels', 'Export PDF haute définition'],
    action: "S'abonner",
    href: '/abonnement-particulier',
    principal: false,
  },
  {
    id: 'entreprise',
    nom: 'Compte entreprise',
    prix: '29 €',
    resume: 'Gestion complète de chantiers',
    points: ['Chantiers illimités', 'Équipes et pointage', 'Budget et dépenses', 'HSE et sécurité'],
    action: 'Créer mon entreprise',
    href: '/inscription',
    principal: true,
  },
];

export default function UpgradePage() {
  const router = useRouter();

  return (
    <AuthShell
      surtitre="Compte entreprise"
      titre="Cette section est réservée aux entreprises"
      intro="Créez votre entreprise pour gérer vos chantiers, ou passez au plan Pro pour vos rapports."
      retour={null}
      pied={
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button type="button" onClick={() => router.back()} className="inline-flex items-center gap-2 font-medium hover:text-app-text">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Retour
          </button>
          <Link href="/demo" className="inline-flex items-center gap-2 font-semibold text-app-accent-text hover:underline">
            Voir la démo <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      }
    >
      <div className="grid gap-px bg-app-border border border-app-border rounded-xl overflow-hidden">
        {OFFRES.map(o => (
          <section key={o.id} aria-labelledby={`offre-${o.id}`} className="relative bg-app-surface p-6">
            {o.principal && <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[3px] bg-app-accent" />}
            <div className="flex items-baseline justify-between gap-4">
              <h2 id={`offre-${o.id}`} className="text-xl font-semibold">{o.nom}</h2>
              <p className="text-2xl font-semibold tracking-[-0.02em]">
                {o.prix}<span className="text-[15px] font-normal text-app-muted"> / mois</span>
              </p>
            </div>
            <p className="mt-1 text-[15px] text-app-muted">{o.resume}</p>
            <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
              {o.points.map(p => (
                <li key={p} className="flex items-center gap-2 text-[15px]">
                  <Check className="w-4 h-4 text-app-success shrink-0" aria-hidden="true" />
                  {p}
                </li>
              ))}
            </ul>
            <Link href={o.href} className={`btn ${o.principal ? 'btn-primary' : 'btn-soft'} w-full h-12 text-base mt-5`}>
              {o.action}
            </Link>
          </section>
        ))}
      </div>
    </AuthShell>
  );
}
