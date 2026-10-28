'use client';
// Briques partagées des pages du back-office.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Modal from '../Modal';
import { Alerte } from '../app/AppKit';

// Valeurs de Rapport.statut (NULL = en attente)
export const STATUT_RAPPORT = {
  en_attente: { label: 'En attente', ton: 'attente' },
  valide:     { label: 'Validé',     ton: 'ok' },
  rejete:     { label: 'Rejeté',     ton: 'alerte' },
};
export const statutRapport = (s) => STATUT_RAPPORT[s || 'en_attente'] || { label: s, ton: 'neutre' };

// Valeurs de l'ENUM Message.statut
export const STATUT_MESSAGE = {
  non_lu:  { label: 'Non lu',  ton: 'cours' },
  lu:      { label: 'Lu',      ton: 'neutre' },
  repondu: { label: 'Répondu', ton: 'ok' },
};

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtDateHeure = (d) => (d ? new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

export function initiales(prenom, nom, repli = '?') {
  return `${(prenom?.[0] || '').toUpperCase()}${(nom?.[0] || '').toUpperCase()}` || repli;
}

export function Avatar({ prenom, nom, taille = 'w-10 h-10' }) {
  return (
    <span aria-hidden="true" className={`${taille} shrink-0 rounded-full border border-app-border bg-app-subtle flex items-center justify-center font-data text-[14px] font-semibold text-app-text`}>
      {initiales(prenom, nom)}
    </span>
  );
}

/** Fenêtre de confirmation d'une action (bloquer, supprimer…). */
export function Confirmation({ isOpen, onClose, titre, children, libelle, danger = false, enCours = false, erreur = '', onConfirmer }) {
  return (
    <Modal isOpen={isOpen} onClose={enCours ? () => {} : onClose} title={titre} size="sm">
      <div className="space-y-4">
        <Alerte>{erreur}</Alerte>
        <div className="text-[15px] text-app-muted space-y-3">{children}</div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} disabled={enCours} className="btn btn-soft">Annuler</button>
          <button type="button" onClick={onConfirmer} disabled={enCours} className={danger ? 'btn btn-danger' : 'btn btn-primary'}>
            {enCours ? 'Traitement…' : libelle}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Pagination simple : précédent, « page x sur y », suivant. */
export function Pagination({ page, total, onChange, libelle }) {
  if (total <= 1) return null;
  return (
    <nav aria-label={libelle} className="flex items-center justify-between gap-3 px-5 py-3 border-t border-app-border">
      <button type="button" onClick={() => onChange(page - 1)} disabled={page <= 1} className="btn btn-soft">
        <ChevronLeft className="w-4 h-4" aria-hidden="true" /> Précédent
      </button>
      <span className="font-data text-[13px] text-app-muted">Page {page} sur {total}</span>
      <button type="button" onClick={() => onChange(page + 1)} disabled={page >= total} className="btn btn-soft">
        Suivant <ChevronRight className="w-4 h-4" aria-hidden="true" />
      </button>
    </nav>
  );
}

/** Ligne « libellé : valeur » des fiches de détail. */
export function Info({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="font-data text-[12px] uppercase tracking-[0.08em] text-app-faint">{label}</dt>
      <dd className="mt-0.5 text-[15px] text-app-text break-words">{children || '—'}</dd>
    </div>
  );
}
