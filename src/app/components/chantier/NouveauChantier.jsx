'use client';
// Modal « Nouveau chantier », monté une fois dans AppLayout.
// N'importe quelle page de l'app l'ouvre avec ouvrirNouveauChantier() (bouton de la sidebar, liste, tableau de bord).
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Modal from '../Modal';
import { useDroits, useFenetreSaisie } from '../app/AppKit';
import FormulaireChantier from './FormulaireChantier';

const EVENEMENT = 'projectra:nouveau-chantier';

export function ouvrirNouveauChantier() {
  window.dispatchEvent(new Event(EVENEMENT));
}

export default function NouveauChantier() {
  const router = useRouter();
  const fenetre = useFenetreSaisie('Abandonner la création du chantier ?');
  const { ouvrir } = fenetre;
  const peut = useDroits();

  useEffect(() => {
    window.addEventListener(EVENEMENT, ouvrir);
    return () => window.removeEventListener(EVENEMENT, ouvrir);
  }, [ouvrir]);

  return (
    <Modal isOpen={fenetre.ouvert && peut('gererChantier')} onClose={fenetre.fermer} title="Nouveau chantier" size="xl">
      <FormulaireChantier
        onModifie={fenetre.onModifie}
        onCancel={fenetre.fermer}
        onSaved={(idChantier) => { fenetre.terminer(); router.push(`/chantiers/${idChantier}`); }}
      />
    </Modal>
  );
}
