'use client';
// Briques communes du contenu des pages de l'app (hors landing) : uniquement des rôles app-*.
import { useCallback, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { Loader2 } from 'lucide-react';
import { aLeDroit } from '../../../../lib/droits';
import { jourLocal } from '../../../../lib/dates';
export { Alerte } from '../auth/AuthKit';

/** Titre de section de page (le h1 est porté par l'en-tête du chantier ou de la page). */
export function EnTetePage({ titre, description, actions, niveau = 'h2' }) {
  const H = niveau;
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
      <div className="min-w-0">
        <H className="text-2xl font-semibold tracking-[-0.02em] text-app-text">{titre}</H>
        {description && <p className="mt-1 text-[15px] text-app-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

/** Panneau à bordure fine, avec en-tête optionnel. */
export function Panneau({ titre, compteur, action, children, className = '', corps = true }) {
  return (
    <section className={`bg-app-surface rounded-xl border border-app-border overflow-hidden ${className}`}>
      {titre && (
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-app-border">
          <h3 className="text-lg font-semibold tracking-[-0.01em] text-app-text flex items-center gap-2">
            {titre}
            {compteur !== undefined && <span className="font-data text-sm font-normal text-app-faint">{compteur}</span>}
          </h3>
          {action}
        </div>
      )}
      {corps ? <div className="p-5">{children}</div> : children}
    </section>
  );
}

const TONS_KPI = {
  neutre: 'text-app-text',
  alerte: 'text-app-danger',
  ok: 'text-app-success',
  accent: 'text-app-accent-text',
};

/** Chiffre clé. À placer dans <GrilleKpi> (trame gap-px). */
export function Kpi({ label, valeur, sous, ton = 'neutre', icone: Icone }) {
  return (
    <div className="bg-app-surface px-5 py-4 min-w-0">
      <p className="flex items-center gap-2 text-[15px] text-app-muted">
        {Icone && <Icone className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />}
        <span className="truncate">{label}</span>
      </p>
      <p className={`mt-1 text-[1.75rem] font-semibold leading-tight tracking-[-0.02em] ${TONS_KPI[ton]}`}>{valeur}</p>
      {sous && <p className="mt-0.5 text-[13px] text-app-faint">{sous}</p>}
    </div>
  );
}

export function GrilleKpi({ children, colonnes = 'grid-cols-2 lg:grid-cols-4', className = 'mb-6' }) {
  return (
    <div className={`grid ${colonnes} gap-px bg-app-border border border-app-border rounded-xl overflow-hidden ${className}`}>
      {children}
    </div>
  );
}

export function EtatVide({ icone: Icone, titre, texte, action }) {
  return (
    <div className="rounded-xl border border-dashed border-app-border-strong bg-app-surface px-6 py-12 text-center">
      {Icone && <Icone className="w-10 h-10 text-app-faint mx-auto mb-3" aria-hidden="true" />}
      {titre && <p className="text-lg font-semibold text-app-text">{titre}</p>}
      {texte && <p className="mt-1 text-[15px] text-app-muted max-w-md mx-auto">{texte}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Chargement({ texte = 'Chargement…' }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 h-40 text-[15px] text-app-muted">
      <Loader2 className="w-5 h-5 animate-spin text-app-faint" aria-hidden="true" />
      {texte}
    </div>
  );
}

/** Barre de progression unique (orange), 0 à 100. */
export function Progression({ valeur, label, className = '' }) {
  const v = Math.max(0, Math.min(100, Math.round(Number(valeur) || 0)));
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div className="flex-1 h-1.5 rounded-full bg-app-subtle border border-app-border overflow-hidden"
        role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label={label}>
        <div className="h-full bg-app-accent" style={{ width: `${v}%` }} />
      </div>
      <span className="font-data text-[13px] text-app-muted w-11 text-right">{v} %</span>
    </div>
  );
}

/**
 * Date au format AAAA-MM-JJ (champ <input type="date">), lue dans le fuseau du navigateur.
 * La base renvoie les DATE à minuit heure locale, sérialisées en UTC (« 2026-01-14T23:00:00Z ») :
 * couper la chaîne donnerait la veille.
 */
export function dateSaisie(d) {
  return d ? jourLocal(d) : '';
}

/** Libellé + champ, pour les formulaires des modales. */
export function Champ({ label, htmlFor, children, aide, className = '' }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="input-neu-label">{label}</label>
      {children}
      {aide && <p className="mt-1 text-[13px] text-app-faint">{aide}</p>}
    </div>
  );
}

// Couleurs de statut : variables --st-* de globals.css (clair et sombre).
const TONS = {
  neutre:  'bg-[var(--st-neutre-bg)] text-[var(--st-neutre-fg)]',
  cours:   'bg-[var(--st-cours-bg)] text-[var(--st-cours-fg)]',
  attente: 'bg-[var(--st-attente-bg)] text-[var(--st-attente-fg)]',
  ok:      'bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)]',
  alerte:  'bg-[var(--st-alerte-bg)] text-[var(--st-alerte-fg)]',
};

/** Pastille à couleur de statut. */
export function Pastille({ ton = 'neutre', children, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${TONS[ton] || TONS.neutre} ${className}`}>
      <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

/** Étiquette neutre (catégorie, type) : pas de couleur par valeur. */
export function Etiquette({ children }) {
  return (
    <span className="inline-flex rounded border border-app-border-strong px-1.5 py-0.5 font-data text-[12px] font-medium text-app-muted whitespace-nowrap">
      {children}
    </span>
  );
}

/** Pastille de priorité : seule « urgente » est rouge, « haute » orange. */
export const PRIORITES = {
  basse:   { label: 'Basse',   point: 'bg-app-border-strong' },
  normale: { label: 'Normale', point: 'bg-app-faint' },
  haute:   { label: 'Haute',   point: 'bg-app-accent' },
  urgente: { label: 'Urgente', point: 'bg-app-danger' },
};

export function Priorite({ priorite }) {
  const p = PRIORITES[priorite] || PRIORITES.normale;
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-app-muted whitespace-nowrap">
      <span aria-hidden="true" className={`w-2 h-2 rounded-full ${p.point}`} />
      {p.label}
    </span>
  );
}

/**
 * État d'un Modal de saisie : demande confirmation avant de fermer si le formulaire a été modifié.
 * Le formulaire appelle onModifie(true|false) ; terminer() ferme sans confirmation après l'enregistrement.
 */
export function useFenetreSaisie(message = 'Abandonner la saisie en cours ?') {
  const [ouvert, setOuvert] = useState(false);
  const modifie = useRef(false);
  const onModifie = useCallback((v) => { modifie.current = v; }, []);
  const ouvrir = useCallback(() => { modifie.current = false; setOuvert(true); }, []);
  const terminer = useCallback(() => { modifie.current = false; setOuvert(false); }, []);
  const fermer = useCallback(() => {
    if (modifie.current && !window.confirm(message)) return;
    terminer();
  }, [message, terminer]);
  return { ouvert, ouvrir, fermer, terminer, onModifie };
}

/**
 * Droits du membre connecté (lib/droits.js) : peut('gererChantier') masque les actions que l'API refuserait.
 * Faux tant que la session charge, pour ne pas faire apparaître puis disparaître les boutons.
 */
export function useDroits() {
  const { data: session } = useSession();
  const role = session?.user?.roleEntreprise;
  return useCallback((droit) => aLeDroit(role, droit), [role]);
}
