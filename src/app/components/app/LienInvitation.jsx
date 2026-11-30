'use client';

import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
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

/** Résultat d'une invitation : lien à partager, et avertissement si l'email n'est pas parti. */
export default function LienInvitation({ lien, emailEnvoye, email }) {
  return (
    <div className="space-y-3">
      {emailEnvoye ? (
        <Alerte ton="succes">Invitation envoyée à {email}. Vous pouvez aussi lui partager ce lien par WhatsApp.</Alerte>
      ) : (
        <Alerte ton="info">L’invitation est créée, mais l’email n’a pas pu être envoyé. Partagez ce lien vous-même (WhatsApp, SMS).</Alerte>
      )}
      <p className="rounded-lg border border-app-border bg-app-subtle px-3 py-2 font-data text-[13px] text-app-text break-all select-all">{lien}</p>
      <BoutonCopierLien lien={lien} />
    </div>
  );
}
