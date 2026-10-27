"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, CheckSquare } from "lucide-react";
import StatutBadge from "../../components/StatutBadge";
import { useChantier } from "../../components/chantier/ChantierContext";
import { Chargement, GrilleKpi, Kpi, Panneau, Priorite, Progression } from "../../components/app/AppKit";

const fmtDate = (d, opts = { day: "numeric", month: "long", year: "numeric" }) =>
  d ? new Date(d).toLocaleDateString("fr-FR", opts) : "—";

const fmtMontant = (v, devise = "XOF") => {
  try {
    return new Intl.NumberFormat("fr-FR", { style: "currency", currency: devise || "XOF", maximumFractionDigits: 0 }).format(v || 0);
  } catch {
    return `${Math.round(v || 0).toLocaleString("fr-FR")} ${devise || ""}`;
  }
};

const debutJour = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

function enRetard(t) {
  return t.statut !== "termine" && t.date_fin_prevue && new Date(t.date_fin_prevue) < debutJour();
}

function LigneTache({ tache }) {
  return (
    <li className="px-5 py-3.5 flex items-center gap-4">
      <div className="flex-1 min-w-0">
        <p className="text-[15px] font-semibold text-app-text truncate">{tache.nom}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatutBadge statut={enRetard(tache) ? "en_retard" : tache.statut} />
          <Priorite priorite={tache.priorite} />
          <span className="font-data text-[13px] text-app-faint">fin {fmtDate(tache.date_fin_prevue, { day: "numeric", month: "short" })}</span>
        </div>
      </div>
      <Progression valeur={tache.pourcentage} label={`Avancement de ${tache.nom}`} className="w-32 shrink-0 hidden sm:flex" />
    </li>
  );
}

function Info({ label, children }) {
  return (
    <div className="py-3 grid grid-cols-[minmax(0,9rem)_1fr] gap-4">
      <dt className="text-[15px] text-app-muted">{label}</dt>
      <dd className="text-[15px] text-app-text min-w-0 break-words">{children || "—"}</dd>
    </div>
  );
}

export default function ChantierApercuPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  const { chantier } = useChantier();
  const [taches, setTaches] = useState(null);
  const [budget, setBudget] = useState(null);

  useEffect(() => {
    fetch(`/api/chantiers/${id}/taches`)
      .then((r) => r.json())
      .then((j) => setTaches(Array.isArray(j.data) ? j.data : []))
      .catch(() => setTaches([]));
    // Le budget n'est visible que pour certains rôles et abonnements : on l'ignore en cas de refus
    fetch(`/api/chantiers/${id}/budget`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setBudget(j?.data || null))
      .catch(() => setBudget(null));
  }, [id]);

  if (!chantier || taches === null) return <Chargement />;

  const retard = taches.filter(enRetard);
  const enCours = taches.filter((t) => t.statut === "en_cours" && !enRetard(t));
  const terminees = taches.filter((t) => t.statut === "termine").length;
  const joursRestants = chantier.date_fin_prevue
    ? Math.ceil((new Date(chantier.date_fin_prevue) - debutJour()) / 86400000)
    : null;

  return (
    <div className="space-y-6">
      <GrilleKpi className="">
        <Kpi label="Tâches terminées" valeur={`${terminees} / ${taches.length}`} />
        <Kpi label="Tâches en retard" valeur={retard.length} ton={retard.length ? "alerte" : "neutre"} />
        <Kpi
          label="Fin prévue"
          valeur={joursRestants === null ? "—" : joursRestants >= 0 ? `J-${joursRestants}` : `+${-joursRestants} j`}
          ton={joursRestants !== null && joursRestants < 0 ? "alerte" : "neutre"}
          sous={fmtDate(chantier.date_fin_prevue)}
        />
        <Kpi label="Photos" valeur={chantier.photo_count ?? 0}
          sous={chantier.dernier_journal_date ? `Dernier journal : ${fmtDate(chantier.dernier_journal_date, { day: "numeric", month: "short" })}` : "Aucun journal"} />
      </GrilleKpi>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-6">
          {retard.length > 0 && (
            <Panneau titre="En retard" compteur={retard.length} corps={false}>
              <ul className="divide-y divide-app-border">{retard.slice(0, 6).map((t) => <LigneTache key={t.id_tache} tache={t} />)}</ul>
            </Panneau>
          )}

          <Panneau
            titre="En cours"
            compteur={enCours.length}
            corps={false}
            action={<Link href={`/chantiers/${id}/taches`} className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-app-accent-text hover:underline">Toutes les tâches <ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>}
          >
            {enCours.length ? (
              <ul className="divide-y divide-app-border">{enCours.slice(0, 8).map((t) => <LigneTache key={t.id_tache} tache={t} />)}</ul>
            ) : (
              <div className="px-5 py-10 text-center">
                <CheckSquare className="w-8 h-8 text-app-faint mx-auto mb-2" aria-hidden="true" />
                <p className="text-[15px] text-app-muted">Aucune tâche en cours.</p>
              </div>
            )}
          </Panneau>
        </div>

        <div className="space-y-6">
          <Panneau titre="Informations">
            <dl className="-my-3 divide-y divide-app-border">
              <Info label="Référence"><span className="font-data">{chantier.reference}</span></Info>
              <Info label="Adresse">{[chantier.adresse, chantier.ville].filter(Boolean).join(", ")}</Info>
              <Info label="Client">
                {chantier.client_nom}
                {chantier.client_telephone && <span className="block text-app-muted">{chantier.client_telephone}</span>}
              </Info>
              <Info label="Période">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4 text-app-faint" aria-hidden="true" />
                  {fmtDate(chantier.date_debut, { day: "numeric", month: "short", year: "numeric" })} → {fmtDate(chantier.date_fin_prevue, { day: "numeric", month: "short", year: "numeric" })}
                </span>
              </Info>
              <Info label="Statut"><StatutBadge statut={chantier.statut} /></Info>
            </dl>
            {chantier.description && <p className="mt-4 pt-4 border-t border-app-border text-[15px] text-app-muted leading-relaxed whitespace-pre-line">{chantier.description}</p>}
          </Panneau>

          {budget && (
            <Panneau
              titre="Budget"
              action={<Link href={`/chantiers/${id}/budget`} className="text-[15px] font-semibold text-app-accent-text hover:underline">Détail</Link>}
            >
              <p className="text-[1.75rem] font-semibold tracking-[-0.02em] text-app-text">{fmtMontant(budget.total_depense_validee, budget.devise)}</p>
              <p className="text-[15px] text-app-muted">dépensés sur {fmtMontant(budget.budget_total, budget.devise)}</p>
              <Progression valeur={budget.pourcentage_consomme} label="Budget consommé" className="mt-4" />
              {budget.reste < 0 && <p className="mt-3 text-[15px] font-semibold text-app-danger">Dépassement de {fmtMontant(-budget.reste, budget.devise)}</p>}
            </Panneau>
          )}
        </div>
      </div>
    </div>
  );
}
