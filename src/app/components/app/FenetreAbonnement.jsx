'use client';
// Modal « Passez au plan Pro » des comptes particuliers (Paramètres, Nouveau rapport).
import { useRouter } from 'next/navigation';
import { Check, Zap } from 'lucide-react';
import Modal from '../Modal';

export default function FenetreAbonnement({ isOpen, onClose, intro, avantages }) {
  const router = useRouter();

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Passez au plan Pro" size="sm">
      <div className="space-y-6">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 shrink-0 rounded-lg bg-app-accent-soft flex items-center justify-center">
            <Zap className="w-5 h-5 text-app-accent-text" aria-hidden="true" />
          </span>
          <p className="text-[15px] text-app-muted">{intro}</p>
        </div>

        <ul className="space-y-2.5">
          {avantages.map((a) => (
            <li key={a} className="flex items-start gap-3 text-[15px] text-app-text">
              <Check className="w-5 h-5 shrink-0 text-app-success" aria-hidden="true" />
              {a}
            </li>
          ))}
        </ul>

        <div className="rounded-lg border border-app-border bg-app-subtle px-4 py-3 text-center">
          <p>
            <span className="text-3xl font-semibold tracking-[-0.02em] text-app-text">9&nbsp;€</span>
            <span className="text-[15px] text-app-muted"> par mois</span>
          </p>
          <p className="mt-0.5 text-[13px] text-app-faint">Sans engagement, annulable à tout moment</p>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <button type="button" onClick={onClose} className="btn btn-soft">Plus tard</button>
          <button type="button" onClick={() => router.push('/abonnement-particulier')} className="btn btn-primary">
            S’abonner
          </button>
        </div>
      </div>
    </Modal>
  );
}
