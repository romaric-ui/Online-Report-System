'use client';
// Briques des pages Sécurité HSE d'un chantier : libellés, badges et navigation interne.
// Les couleurs viennent des variables --st-* de globals.css (clair et sombre).
import Link from 'next/link';
import { usePathname } from 'next/navigation';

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

export const TYPE_CHECKLIST = {
  quotidienne: 'Quotidienne',
  ouverture:   'Ouverture',
  specifique:  'Spécifique',
  audit:       'Audit',
};

export const STATUT_CHECKLIST = {
  en_cours:     { label: 'En cours',     ton: 'cours' },
  complete:     { label: 'Complète',     ton: 'ok' },
  non_conforme: { label: 'Non conforme', ton: 'alerte' },
};

export const TYPE_INCIDENT = {
  accident:             'Accident',
  presqu_accident:      'Presqu’accident',
  situation_dangereuse: 'Situation dangereuse',
};

export const GRAVITE = {
  mineur:     { label: 'Mineur',     ton: 'neutre' },
  moyen:      { label: 'Moyen',      ton: 'attente' },
  grave:      { label: 'Grave',      ton: 'alerte' },
  tres_grave: { label: 'Très grave', ton: 'alerte' },
};

export const STATUT_INCIDENT = {
  declare:    { label: 'Déclaré',    ton: 'attente' },
  en_enquete: { label: 'En enquête', ton: 'cours' },
  clos:       { label: 'Clos',       ton: 'ok' },
};

/** Ton d'un score de conformité (en %). */
export function tonScore(score) {
  if (score === null || score === undefined) return 'neutre';
  if (score >= 80) return 'ok';
  if (score >= 50) return 'attente';
  return 'alerte';
}

export function BadgeDef({ def, valeur }) {
  const d = def[valeur];
  return <Pastille ton={d?.ton}>{d?.label ?? valeur}</Pastille>;
}

const ONGLETS_HSE = [
  { seg: '',          label: 'Vue d’ensemble' },
  { seg: 'checklist', label: 'Checklists' },
  { seg: 'incidents', label: 'Incidents' },
  { seg: 'stock',     label: 'Stock' },
];

/** Navigation entre les pages HSE, sous les onglets du chantier. */
export function NavHse({ id }) {
  const pathname = usePathname();
  const base = `/chantiers/${id}/securite`;
  const actif = pathname.slice(base.length).split('/')[1] || '';

  return (
    <nav aria-label="Sécurité HSE" className="mb-6 flex flex-wrap gap-2">
      {ONGLETS_HSE.map(({ seg, label }) => {
        const courant = seg === actif;
        return (
          <Link
            key={seg}
            href={seg ? `${base}/${seg}` : base}
            aria-current={courant ? 'page' : undefined}
            className={`inline-flex items-center h-10 rounded-full border px-4 text-[14px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent ${courant ? 'border-app-text bg-app-text text-app-surface' : 'border-app-border-strong bg-app-surface text-app-text hover:bg-app-hover'}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
