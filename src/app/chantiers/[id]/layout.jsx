'use client';

// Cadre commun à toutes les pages d'un chantier : barre latérale, en-tête
// (nom, statut, avancement) et onglets. Les onglets sont de simples liens
// défilants, utilisables au doigt sur tablette.
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { ChevronRight, MapPin } from 'lucide-react';
import AppLayout from '../../components/AppLayout';
import StatutBadge from '../../components/StatutBadge';
import { ChantierContext } from '../../components/chantier/ChantierContext';
import { useDroits } from '../../components/app/AppKit';
import ActionsChantier, { BandeauPause } from '../../components/chantier/ActionsChantier';
import { libelleNumero } from '../../../../lib/chantier-statut';

const ONGLETS = [
  { cle: '',             label: "Vue d'ensemble" },
  { cle: 'taches',       label: 'Tâches' },
  { cle: 'planning',     label: 'Planning' },
  { cle: 'journal',      label: 'Journal' },
  { cle: 'photos',       label: 'Photos' },
  { cle: 'equipe',       label: 'Équipe' },
  { cle: 'pointage',     label: 'Pointage', droit: 'pointer' },
  { cle: 'materiel',     label: 'Matériel' },
  { cle: 'budget',       label: 'Budget', droit: 'suivreBudget' },
  { cle: 'securite',     label: 'Sécurité' },
  { cle: 'documents',    label: 'Documents' },
  { cle: 'chat',         label: 'Discussion' },
  { cle: 'rapport-auto', label: 'Rapports', droit: 'redigerRapport' },
];

export default function ChantierLayout({ children }) {
  const { id } = useParams();
  const pathname = usePathname();
  const [chantier, setChantier] = useState(null);
  const [introuvable, setIntrouvable] = useState(false);
  const actifRef = useRef(null);
  const peut = useDroits();

  const recharger = useCallback(async () => {
    try {
      const res = await fetch(`/api/chantiers/${id}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) { setIntrouvable(true); return; }
      setChantier(json.data);
    } catch {
      // l'en-tête reste minimal, la page affiche sa propre erreur
    }
  }, [id]);

  useEffect(() => { recharger(); }, [recharger]);

  const base = `/chantiers/${id}`;
  const reste = pathname.slice(base.length).replace(/^\//, '');
  const actif = reste.split('/')[0];

  // Garde l'onglet actif visible quand la barre défile (tablette, mobile)
  useEffect(() => {
    actifRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [actif]);

  const progression = Math.round(Number(chantier?.progression) || 0);
  const lieu = [chantier?.ville, chantier?.pays].filter(Boolean).join(', ');

  return (
    <AppLayout>
      <ChantierContext.Provider value={{ chantier, recharger }}>
        <header className="-mx-4 md:-mx-6 -mt-6 mb-6 bg-app-surface border-b border-app-border">
          <div className="px-4 md:px-6 pt-5">
            <nav aria-label="Fil d'Ariane" className="flex items-center gap-1.5 text-[15px] text-app-muted">
              <Link href="/chantiers" className="hover:text-app-text rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent">
                Chantiers
              </Link>
              <ChevronRight className="w-4 h-4 text-app-faint" aria-hidden="true" />
              <span className="font-data text-[13px] text-app-faint">
                {libelleNumero(id)}{chantier?.reference ? ` · ${chantier.reference}` : ''}
              </span>
            </nav>

            <div className="mt-2 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-[1.75rem] sm:text-[2rem] font-semibold leading-[1.08] tracking-[-0.025em] text-app-text truncate">
                    {introuvable ? 'Chantier introuvable' : chantier?.nom || ' '}
                  </h1>
                  {chantier?.statut && <StatutBadge statut={chantier.statut} className="text-[13px]" />}
                </div>
                {(lieu || chantier?.client_nom) && (
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px] text-app-muted">
                    {lieu && <span className="inline-flex items-center gap-1.5"><MapPin className="w-4 h-4 text-app-faint" aria-hidden="true" />{lieu}</span>}
                    {chantier?.client_nom && <span>Client : {chantier.client_nom}</span>}
                  </p>
                )}
                <div className="mt-3">
                  <ActionsChantier chantier={chantier} recharger={recharger} />
                </div>
              </div>

              {chantier && (
                <div className="w-full lg:w-64 shrink-0">
                  <div className="flex items-baseline justify-between text-[15px]">
                    <span className="text-app-muted">Avancement</span>
                    <span className="font-data font-medium text-app-text">{progression} %</span>
                  </div>
                  <div
                    className="mt-1.5 h-2 rounded-full bg-app-subtle border border-app-border overflow-hidden"
                    role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progression} aria-label="Avancement du chantier"
                  >
                    <div className="h-full bg-app-accent" style={{ width: `${progression}%` }} />
                  </div>
                </div>
              )}
            </div>
            <BandeauPause chantier={chantier} />
          </div>

          <nav aria-label="Sections du chantier" className="mt-4 px-2 md:px-4 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <ul className="flex min-w-max">
              {ONGLETS.filter(({ droit }) => !droit || peut(droit)).map(({ cle, label }) => {
                const estActif = actif === cle;
                return (
                  <li key={cle || 'apercu'}>
                    <Link
                      ref={estActif ? actifRef : undefined}
                      href={cle ? `${base}/${cle}` : base}
                      aria-current={estActif ? 'page' : undefined}
                      className={`relative flex items-center h-12 px-3 text-[15px] font-medium whitespace-nowrap transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-app-accent ${
                        estActif ? 'text-app-text' : 'text-app-muted hover:text-app-text'
                      }`}
                    >
                      {label}
                      {estActif && <span aria-hidden="true" className="absolute left-3 right-3 bottom-0 h-[3px] bg-app-accent" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </header>

        {children}
      </ChantierContext.Provider>
    </AppLayout>
  );
}
