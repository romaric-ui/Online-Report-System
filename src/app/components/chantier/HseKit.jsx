'use client';
// Briques des pages Sécurité HSE d'un chantier : libellés, badges et navigation interne.
// Pastille et Etiquette viennent d'AppKit (réexportées ici pour les pages HSE).
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Etiquette, Pastille } from '../app/AppKit';

export { Pastille, Etiquette };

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
