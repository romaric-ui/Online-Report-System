'use client';

import { useCallback, useEffect, useState } from 'react';
import { HardHat, UserPlus, UserMinus } from 'lucide-react';
import Modal from '../Modal';
import { Alerte, Champ, Panneau, useDroits } from '../app/AppKit';

// Chefs de chantier affectés au chantier : seuls eux, parmi les chefs, voient et gèrent ce chantier.
// L'admin de l'entreprise les affecte et les retire ; les autres membres voient la liste.
export default function ChefsChantier({ chantierId }) {
  const peut = useDroits();
  const gerer = peut('gererEntreprise');

  const [affectes, setAffectes] = useState([]);
  const [disponibles, setDisponibles] = useState([]);
  const [erreur, setErreur] = useState('');
  const [ouvert, setOuvert] = useState(false);
  const [choix, setChoix] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [erreurModal, setErreurModal] = useState('');

  const charger = useCallback(async () => {
    try {
      const res = await fetch(`/api/chantiers/${chantierId}/chefs`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger les chefs de chantier');
      setAffectes(json.data.affectes || []);
      setDisponibles(json.data.disponibles || []);
      setErreur('');
    } catch (err) {
      setErreur(err.message);
    }
  }, [chantierId]);

  useEffect(() => { charger(); }, [charger]);

  const affecter = async (e) => {
    e.preventDefault();
    if (!choix) { setErreurModal('Sélectionnez un chef de chantier.'); return; }
    setEnCours(true);
    setErreurModal('');
    try {
      const res = await fetch(`/api/chantiers/${chantierId}/chefs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_utilisateur: Number(choix) }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Affectation impossible');
      setOuvert(false);
      await charger();
    } catch (err) {
      setErreurModal(err.message);
    } finally {
      setEnCours(false);
    }
  };

  const retirer = async (chef) => {
    if (!window.confirm(`Retirer ${chef.prenom} ${chef.nom} de ce chantier ? Il n'y aura plus accès.`)) return;
    try {
      const res = await fetch(`/api/chantiers/${chantierId}/chefs?id_utilisateur=${chef.id_utilisateur}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Retrait impossible');
      await charger();
    } catch (err) {
      setErreur(err.message);
    }
  };

  const bouton = gerer && (
    <button type="button" onClick={() => { setChoix(''); setErreurModal(''); setOuvert(true); }} className="btn btn-soft">
      <UserPlus className="w-4 h-4" aria-hidden="true" /> Affecter un chef
    </button>
  );

  return (
    <>
      <Panneau titre="Chefs de chantier" compteur={affectes.length} action={bouton} corps={false} className="mb-6">
        {erreur && <div className="p-5"><Alerte>{erreur}</Alerte></div>}
        {affectes.length === 0 ? (
          <p className="px-5 py-4 text-[15px] text-app-muted">
            Aucun chef de chantier affecté : seuls l&apos;administrateur et les conducteurs de travaux voient ce chantier.
          </p>
        ) : (
          <ul className="divide-y divide-app-border">
            {affectes.map((chef) => (
              <li key={chef.id_utilisateur} className="flex items-center justify-between gap-4 px-5 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <HardHat className="w-5 h-5 text-app-faint shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-semibold text-app-text truncate">{chef.prenom} {chef.nom}</p>
                    <p className="font-data text-[13px] text-app-muted truncate">{chef.email}</p>
                  </div>
                </div>
                {gerer && (
                  <button type="button" onClick={() => retirer(chef)} className="btn btn-soft text-app-danger shrink-0">
                    <UserMinus className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Retirer</span>
                    <span className="sr-only sm:hidden">Retirer {chef.prenom} {chef.nom}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panneau>

      <Modal isOpen={ouvert} onClose={() => setOuvert(false)} title="Affecter un chef de chantier">
        <form onSubmit={affecter} className="space-y-4">
          <Alerte>{erreurModal}</Alerte>
          {disponibles.length === 0 ? (
            <p className="text-[15px] text-app-muted">
              Aucun autre chef de chantier dans l&apos;entreprise. Invitez-en un depuis « Mon équipe » avec le rôle Chef de chantier.
            </p>
          ) : (
            <Champ label="Chef de chantier *" htmlFor="chef-choix">
              <select id="chef-choix" value={choix} onChange={(e) => setChoix(e.target.value)} className="select-neu" required>
                <option value="">Sélectionner un chef de chantier</option>
                {disponibles.map((c) => (
                  <option key={c.id_utilisateur} value={c.id_utilisateur}>{c.prenom} {c.nom} · {c.email}</option>
                ))}
              </select>
            </Champ>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setOuvert(false)} className="btn btn-soft">Annuler</button>
            {disponibles.length > 0 && (
              <button type="submit" disabled={enCours} className="btn btn-primary">{enCours ? 'Affectation…' : 'Affecter'}</button>
            )}
          </div>
        </form>
      </Modal>
    </>
  );
}
