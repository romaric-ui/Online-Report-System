'use client';
// Briques partagées des rapports (rapports de chantier et rapports d'inspection) : statut de validation
// et fenêtre de décision. Valeurs : ENUM statut_rapport de lib/enums.js.
import { useState } from 'react';
import { CheckCircle, XCircle } from 'lucide-react';
import Modal from '../Modal';
import { Alerte, Champ } from '../app/AppKit';

export const STATUT_RAPPORT = {
  en_attente: { label: 'En attente de validation', court: 'En attente', ton: 'attente' },
  valide:     { label: 'Validé', court: 'Validé', ton: 'ok' },
  rejete:     { label: 'Rejeté', court: 'Rejeté', ton: 'alerte' },
};

export const statutRapport = (s) => STATUT_RAPPORT[s] || STATUT_RAPPORT.en_attente;

export const nomPersonne = (prenom, nom) => [prenom, nom].filter(Boolean).join(' ') || 'Compte supprimé';

/** Boutons Rejeter / Valider (à n'afficher que si la session peut décider). */
export function BoutonsDecision({ onDecider }) {
  return (
    <>
      <button type="button" onClick={() => onDecider('rejete')} className="btn btn-soft">
        <XCircle className="w-4 h-4" aria-hidden="true" /> Rejeter
      </button>
      <button type="button" onClick={() => onDecider('valide')} className="btn btn-primary">
        <CheckCircle className="w-4 h-4" aria-hidden="true" /> Valider
      </button>
    </>
  );
}

/**
 * Fenêtre de validation ou de rejet. `type` : 'valide' | 'rejete' (null = fermée) ; `resume` : rappel du rapport.
 * `onConfirmer(commentaire)` lève une erreur dont le message s'affiche dans la fenêtre.
 */
export function FenetreDecision({ type, resume, onFermer, onConfirmer }) {
  const [commentaire, setCommentaire] = useState('');
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);

  const fermer = () => {
    if (enCours) return;
    setCommentaire(''); setErreur('');
    onFermer();
  };

  const confirmer = async (e) => {
    e.preventDefault();
    if (type === 'rejete' && !commentaire.trim()) {
      setErreur('Indiquez la raison du rejet : elle est envoyée à l’auteur.');
      return;
    }
    setEnCours(true); setErreur('');
    try {
      await onConfirmer(commentaire.trim());
      setCommentaire('');
    } catch (err) {
      setErreur(err.message || 'Erreur inattendue');
    } finally {
      setEnCours(false);
    }
  };

  return (
    <Modal isOpen={!!type} onClose={fermer} title={type === 'valide' ? 'Valider le rapport' : 'Rejeter le rapport'} size="md">
      {type && (
        <form onSubmit={confirmer} noValidate className="space-y-4">
          <Alerte>{erreur}</Alerte>
          {resume && <p className="text-[15px] text-app-muted">{resume}</p>}
          <Champ label={type === 'rejete' ? 'Raison du rejet *' : 'Commentaire (facultatif)'} htmlFor="rapport-commentaire"
            aide="Ce texte est envoyé à l’auteur par email.">
            <textarea id="rapport-commentaire" rows={4} value={commentaire} onChange={(e) => { setCommentaire(e.target.value); setErreur(''); }}
              maxLength={2000} className="textarea-neu" autoFocus />
          </Champ>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2">
            <button type="button" onClick={fermer} disabled={enCours} className="btn btn-soft">Annuler</button>
            <button type="submit" disabled={enCours} className={type === 'valide' ? 'btn btn-primary' : 'btn btn-danger'}>
              {enCours ? 'Traitement…' : type === 'valide' ? 'Valider le rapport' : 'Rejeter le rapport'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/** Envoie une décision et renvoie le message de réussite ; lève une erreur lisible sinon. */
export async function envoyerDecision(url, methode, statut, commentaire) {
  const res = await fetch(url, {
    method: methode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ statut, commentaire }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) throw new Error(json.error?.message || 'Le rapport n’a pas pu être traité.');
  const verbe = statut === 'valide' ? 'validé' : 'rejeté';
  return json.data?.emailEnvoye
    ? `Rapport ${verbe}. Son auteur a été prévenu par email.`
    : `Rapport ${verbe}. L’email à son auteur n’a pas pu être envoyé.`;
}
