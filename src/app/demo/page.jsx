"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Lock,
  BarChart3,
  Users,
  Wrench,
  ShieldCheck,
  FileText,
  MessageSquare,
  TrendingUp,
  Calendar,
  CheckCircle,
} from "lucide-react";
import StatutBadge from "../components/StatutBadge";
import { Chargement, GrilleKpi, Kpi, Progression } from "../components/app/AppKit";

const SECTIONS = [
  { label: "Tâches et planning", icon: BarChart3, desc: "15 tâches · 3 en cours · Gantt CPM", locked: false },
  { label: "Équipe et pointage", icon: Users, desc: "8 ouvriers · 85 % de présence · 30 jours", locked: false },
  { label: "Budget et dépenses", icon: TrendingUp, desc: "45 M F prévus · 22 M F dépensés · 49 %", locked: false },
  { label: "Sécurité HSE", icon: ShieldCheck, desc: "5 incidents · score moyen 88 %", locked: false },
  { label: "Matériel", icon: Wrench, desc: "6 équipements affectés", locked: false },
  { label: "Documents", icon: FileText, desc: "Plans, contrats, permis…", locked: true },
  { label: "Messagerie interne", icon: MessageSquare, desc: "Messagerie par chantier", locked: true },
  { label: "Rapports PDF automatiques", icon: FileText, desc: "Génération automatique", locked: true },
  { label: "Gantt avancé", icon: BarChart3, desc: "Chemin critique · dépendances", locked: false },
];

export default function DemoPage() {
  const { status } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (status === "loading") return;
    fetchDemo();
  }, [status]);

  const fetchDemo = async () => {
    try {
      await fetch(`/api/demo/chantier`);
    } catch {
    } finally {
      setLoading(false);
    }
  };

  if (loading)
    return (
      <div className="min-h-screen bg-app-bg">
        <Chargement texte="Chargement de la démo…" />
      </div>
    );

  return (
    <div className="min-h-screen bg-app-bg text-app-text">
      {/* Bandeau démo */}
      <div className="bg-app-surface border-b border-app-border px-4 sm:px-6 py-3">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px]">
            <span className="font-data text-[12px] font-semibold uppercase tracking-[0.08em] text-app-accent-text">Mode démo</span>
            <span className="text-app-muted">Toutes les données sont fictives.</span>
          </p>
          <button type="button" onClick={() => router.push("/inscription")} className="btn btn-primary">
            Créer mon compte <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* En-tête du chantier */}
        <section className="rounded-xl bg-app-surface border border-app-border p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <StatutBadge statut="en_cours" />
            <span className="font-data text-[13px] text-app-faint">Réf. DEMO-2024</span>
          </div>
          <h1 className="text-[1.75rem] sm:text-3xl font-semibold leading-[1.08] tracking-[-0.025em]">
            Construction Villa R+2 à Cotonou
          </h1>
          <p className="mt-1 text-[15px] text-app-muted">
            Quartier Fidjrossè, Cotonou, Bénin · Client : famille ADANDE
          </p>
          <Progression valeur={67} label="Avancement du chantier" className="mt-5" />
        </section>

        <GrilleKpi className="">
          <Kpi label="Budget prévu" valeur="45 000 000 F" icone={TrendingUp} />
          <Kpi label="Fin prévue" valeur="30 oct. 2024" icone={Calendar} />
          <Kpi label="Équipe" valeur="8 ouvriers" icone={Users} />
          <Kpi label="Tâches" valeur="15" icone={CheckCircle} />
        </GrilleKpi>

        {/* Modules */}
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {SECTIONS.map(({ label, icon: Icon, desc, locked }) => {
            const contenu = (
              <>
                <div className="flex items-start justify-between mb-3">
                  <span className="w-10 h-10 rounded-lg border border-app-border bg-app-subtle flex items-center justify-center">
                    <Icon className="w-5 h-5 text-app-faint" aria-hidden="true" />
                  </span>
                  {locked && <Lock className="w-4 h-4 text-app-faint" aria-label="Réservé aux comptes" />}
                </div>
                <h2 className="font-semibold text-app-text mb-1">{label}</h2>
                <p className="text-[15px] text-app-muted">{desc}</p>
                {locked && (
                  <p className="mt-2 inline-flex items-center gap-1 text-[15px] font-semibold text-app-accent-text">
                    Créer un compte <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </p>
                )}
              </>
            );
            return (
              <li key={label}>
                {locked ? (
                  <button
                    type="button"
                    onClick={() => router.push("/inscription")}
                    className="h-full w-full p-5 rounded-xl bg-app-subtle border border-dashed border-app-border-strong text-left transition-colors hover:bg-app-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent"
                  >
                    {contenu}
                  </button>
                ) : (
                  <div className="h-full p-5 rounded-xl bg-app-surface border border-app-border">{contenu}</div>
                )}
              </li>
            );
          })}
        </ul>

        {/* Appel à l'inscription */}
        <section className="rounded-xl bg-app-surface border border-app-border p-6 sm:p-8 text-center">
          <h2 className="text-2xl font-semibold tracking-[-0.02em] mb-2">
            Prêt à gérer vos vrais chantiers&nbsp;?
          </h2>
          <p className="text-[15px] text-app-muted mb-6">
            Créez votre compte entreprise et commencez votre essai gratuit de 7 jours.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button type="button" onClick={() => router.push("/inscription")} className="btn btn-primary">
              Démarrer l’essai gratuit
            </button>
            <button type="button" onClick={() => router.push("/bienvenue")} className="btn btn-soft">
              Retour
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
