'use client';

import { useState } from 'react';
import { Copy, Check, Mail } from 'lucide-react';
import { Alerte } from './AppKit';

/** Bouton qui copie un lien d'invitation (à partager par WhatsApp si l'email n'arrive pas). */
export function BoutonCopierLien({ lien, libelle = 'Copier le lien', className = 'btn btn-soft' }) {
  const [copie, setCopie] = useState(false);
  const [echec, setEchec] = useState(false);

  const copier = async () => {
    try {
      await navigator.clipboard.writeText(lien);
      setEchec(false);
      setCopie(true);
      setTimeout(() => setCopie(false), 2000);
    } catch {
      setEchec(true);
    }
  };

  return (
    <button type="button" onClick={copier} className={className} title={echec ? 'Copie impossible : ouvrez l’invitation et copiez le lien à la main' : undefined}>
      {copie ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
      <span aria-live="polite">{copie ? 'Lien copié' : echec ? 'Copie impossible' : libelle}</span>
    </button>
  );
}

/**
 * Renvoie l'email d'une invitation en attente (elle repart pour 7 jours).
 * onErreur(message) : refus ou échec d'envoi, affiché par le parent ;
 * onRenvoye({ date_expiration }) : après un envoi réussi.
 */
export function BoutonRenvoyerEmail({ idInvitation, libelle = 'Renvoyer par email', onErreur, onRenvoye, className = 'btn btn-soft' }) {
  const [etat, setEtat] = useState('repos'); // repos | envoi | envoye

  const renvoyer = async () => {
    setEtat('envoi');
    onErreur?.('');
    try {
      const res = await fetch(`/api/invitations/${idInvitation}/renvoyer`, { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Renvoi impossible.');
      if (!json.data.email_envoye) throw new Error('L’email n’a pas pu partir. Réessayez plus tard, ou partagez le lien.');
      setEtat('envoye');
      onRenvoye?.(json.data);
    } catch (err) {
      setEtat('repos');
      onErreur?.(err.message);
    }
  };

  return (
    <button type="button" onClick={renvoyer} disabled={etat === 'envoi'} className={className}>
      {etat === 'envoye' ? <Check className="w-4 h-4" aria-hidden="true" /> : <Mail className="w-4 h-4" aria-hidden="true" />}
      <span aria-live="polite">{etat === 'envoi' ? 'Envoi…' : etat === 'envoye' ? 'Email renvoyé' : libelle}</span>
    </button>
  );
}

/** Résultat d'une invitation : lien à partager, et nouvel essai d'envoi si l'email n'est pas parti. */
export default function LienInvitation({ idInvitation, lien, emailEnvoye, email }) {
  const [erreur, setErreur] = useState('');
  const [renvoye, setRenvoye] = useState(false);
  const parti = emailEnvoye || renvoye;

  return (
    <div className="space-y-3">
      {parti ? (
        <Alerte ton="succes">Invitation envoyée à {email}. Vous pouvez aussi lui partager ce lien par WhatsApp.</Alerte>
      ) : (
        <Alerte ton="info">L’invitation est créée, mais l’email n’a pas pu être envoyé. Réessayez l’envoi, ou partagez ce lien vous-même (WhatsApp, SMS).</Alerte>
      )}
      <Alerte>{erreur}</Alerte>
      <p className="rounded-lg border border-app-border bg-app-subtle px-3 py-2 font-data text-[13px] text-app-text break-all select-all">{lien}</p>
      <div className="flex flex-wrap gap-2">
        <BoutonCopierLien lien={lien} />
        {!parti && idInvitation && (
          <BoutonRenvoyerEmail idInvitation={idInvitation} libelle="Réessayer l’envoi" onErreur={setErreur} onRenvoye={() => setRenvoye(true)} />
        )}
      </div>
    </div>
  );
}
