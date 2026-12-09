'use client';

import { useCallback, useEffect, useState } from 'react';
import { HardHat, UserPlus, UserMinus, Send, Mail } from 'lucide-react';
import Modal from '../Modal';
import { Alerte, Champ, Etiquette, Panneau, Pastille, useDroits } from '../app/AppKit';
import LienInvitation, { BoutonRenvoyerEmail } from '../app/LienInvitation';
import { ROLE_CHEF, ROLE_OUVRIER } from '../../../../lib/droits';

// Rôles qu'on affecte à un chantier : les seuls qui ne voient pas tous les chantiers de l'entreprise
const ROLES = { [ROLE_CHEF]: 'Chef de chantier', [ROLE_OUVRIER]: 'Ouvrier' };
const libelle = (membre) => ROLES[membre.id_role_entreprise] || '';

const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

// Chefs de chantier et ouvriers affectés au chantier : seuls eux, parmi ces rôles, voient ce chantier.
// L'admin de l'entreprise les affecte et les retire ; les autres membres voient la liste.
// Un chef ou un ouvrier qui n'a pas encore de compte est invité depuis le même modal : il reçoit le chantier en acceptant.
export default function ChefsChantier({ chantierId }) {
  const peut = useDroits();
  const gerer = peut('gererEntreprise');

  const [affectes, setAffectes] = useState([]);
  const [disponibles, setDisponibles] = useState([]);
  const [invites, setInvites] = useState([]);
  const [erreur, setErreur] = useState('');
  const [ouvert, setOuvert] = useState(false);
  const [mode, setMode] = useState('existant');
  const [choix, setChoix] = useState('');
  const [email, setEmail] = useState('');
  const [roleInvite, setRoleInvite] = useState(String(ROLE_CHEF));
  const [invitation, setInvitation] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const [erreurModal, setErreurModal] = useState('');

  const charger = useCallback(async () => {
    try {
      const res = await fetch(`/api/chantiers/${chantierId}/chefs`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger les comptes affectés');
      setAffectes(json.data.affectes || []);
      setDisponibles(json.data.disponibles || []);
      setInvites(json.data.invites || []);
      setErreur('');
    } catch (err) {
      setErreur(err.message);
    }
  }, [chantierId]);

  useEffect(() => { charger(); }, [charger]);

  const ouvrir = () => {
    setChoix('');
    setEmail('');
    setRoleInvite(String(ROLE_CHEF));
    setInvitation(null);
    setErreurModal('');
    // Personne d'inscrit à proposer : on passe directement à l'invitation
    setMode(disponibles.length ? 'existant' : 'invitation');
    setOuvert(true);
  };

  const affecter = async (e) => {
    e.preventDefault();
    if (!choix) { setErreurModal('Sélectionnez un compte.'); return; }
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

  const inviter = async (e) => {
    e.preventDefault();
    if (!email.trim()) { setErreurModal('Indiquez l’adresse email de la personne à inviter.'); return; }
    setEnCours(true);
    setErreurModal('');
    try {
      const res = await fetch('/api/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, id_role_entreprise: Number(roleInvite), chantiers: [Number(chantierId)] }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Invitation impossible');
      setInvitation({
        id: json.data.id_invitation, lien: json.data.lien_invitation, emailEnvoye: json.data.email_envoye, email: json.data.email,
      });
      setEmail('');
      await charger();
    } catch (err) {
      setErreurModal(err.message);
    } finally {
      setEnCours(false);
    }
  };

  const retirer = async (membre) => {
    if (!window.confirm(`Retirer ${membre.prenom} ${membre.nom} de ce chantier ? Il n'y aura plus accès.`)) return;
    try {
      const res = await fetch(`/api/chantiers/${chantierId}/chefs?id_utilisateur=${membre.id_utilisateur}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Retrait impossible');
      await charger();
    } catch (err) {
      setErreur(err.message);
    }
  };

  const bouton = gerer && (
    <button type="button" onClick={ouvrir} className="btn btn-soft">
      <UserPlus className="w-4 h-4" aria-hidden="true" /> Affecter
    </button>
  );

  const onglet = (valeur, libelle) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === valeur}
      onClick={() => { setMode(valeur); setErreurModal(''); setInvitation(null); }}
      className={`flex-1 h-10 rounded-md text-[15px] font-semibold transition-colors ${
        mode === valeur ? 'bg-app-surface text-app-text border border-app-border' : 'text-app-muted hover:text-app-text'
      }`}
    >
      {libelle}
    </button>
  );

  return (
    <>
      <Panneau titre="Chefs et ouvriers affectés" compteur={affectes.length} action={bouton} corps={false} className="mb-6">
        {erreur && <div className="p-5"><Alerte>{erreur}</Alerte></div>}
        {affectes.length === 0 && invites.length === 0 ? (
          <p className="px-5 py-4 text-[15px] text-app-muted">
            Aucun chef ni ouvrier affecté : seuls l&apos;administrateur et les conducteurs de travaux voient ce chantier.
          </p>
        ) : (
          <ul className="divide-y divide-app-border">
            {affectes.map((membre) => (
              <li key={membre.id_utilisateur} className="flex items-center justify-between gap-4 px-5 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <HardHat className="w-5 h-5 text-app-faint shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-semibold text-app-text truncate">
                      {membre.prenom} {membre.nom} <span className="ml-1 align-middle"><Etiquette>{libelle(membre)}</Etiquette></span>
                    </p>
                    <p className="font-data text-[13px] text-app-muted truncate">{membre.email}</p>
                  </div>
                </div>
                {gerer && (
                  <button type="button" onClick={() => retirer(membre)} className="btn btn-soft text-app-danger shrink-0">
                    <UserMinus className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Retirer</span>
                    <span className="sr-only sm:hidden">Retirer {membre.prenom} {membre.nom}</span>
                  </button>
                )}
              </li>
            ))}
            {invites.map((inv) => (
              <li key={`inv-${inv.id_invitation}`} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Mail className="w-5 h-5 text-app-faint shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-data text-[14px] text-app-text truncate">
                      {inv.email} <Pastille ton="attente" className="ml-1 align-middle">Invité</Pastille>
                      {libelle(inv) && <span className="ml-1 align-middle"><Etiquette>{libelle(inv)}</Etiquette></span>}
                    </p>
                    <p className="text-[13px] text-app-muted">Recevra ce chantier en acceptant · expire le {fmtDate(inv.date_expiration)}</p>
                  </div>
                </div>
                <BoutonRenvoyerEmail
                  idInvitation={inv.id_invitation}
                  onErreur={setErreur}
                  onRenvoye={(d) => setInvites((prev) => prev.map((i) => (
                    i.id_invitation === inv.id_invitation ? { ...i, date_expiration: d.date_expiration } : i)))}
                  className="btn btn-soft shrink-0"
                />
              </li>
            ))}
          </ul>
        )}
      </Panneau>

      <Modal isOpen={ouvert} onClose={() => setOuvert(false)} title="Affecter au chantier">
        <div className="space-y-4">
          <div role="tablist" aria-label="Compte existant ou invitation" className="flex gap-1 rounded-lg bg-app-subtle p-1">
            {onglet('existant', 'Déjà inscrit')}
            {onglet('invitation', 'Nouveau compte')}
          </div>

          <Alerte>{erreurModal}</Alerte>

          {mode === 'existant' ? (
            <form onSubmit={affecter} className="space-y-4">
              {disponibles.length === 0 ? (
                <p className="text-[15px] text-app-muted">
                  Aucun autre chef de chantier ni ouvrier inscrit dans l&apos;entreprise. Invitez-le depuis l&apos;onglet « Nouveau compte ».
                </p>
              ) : (
                <Champ label="Chef de chantier ou ouvrier *" htmlFor="chef-choix">
                  <select id="chef-choix" value={choix} onChange={(e) => setChoix(e.target.value)} className="select-neu" required>
                    <option value="">Sélectionner un compte</option>
                    {disponibles.map((c) => (
                      <option key={c.id_utilisateur} value={c.id_utilisateur}>{c.prenom} {c.nom} · {libelle(c)} · {c.email}</option>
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
          ) : (
            <form onSubmit={inviter} className="space-y-4">
              <Champ label="Rôle *" htmlFor="chef-role">
                <select id="chef-role" value={roleInvite} onChange={(e) => setRoleInvite(e.target.value)} className="select-neu" required>
                  {Object.entries(ROLES).map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}
                </select>
              </Champ>
              <Champ
                label="Email *"
                htmlFor="chef-email"
                aide="Il reçoit un lien pour créer son compte. Ce chantier lui est confié dès qu’il accepte."
              >
                <input
                  id="chef-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="prenom.nom@exemple.com"
                  autoComplete="off"
                  required
                  className="input-neu"
                />
              </Champ>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setOuvert(false)} className="btn btn-soft">{invitation ? 'Fermer' : 'Annuler'}</button>
                <button type="submit" disabled={enCours} className="btn btn-primary">
                  <Send className="w-4 h-4" aria-hidden="true" />{enCours ? 'Envoi…' : 'Envoyer l’invitation'}
                </button>
              </div>
              {invitation && (
                <LienInvitation idInvitation={invitation.id} lien={invitation.lien} emailEnvoye={invitation.emailEnvoye} email={invitation.email} />
              )}
            </form>
          )}
        </div>
      </Modal>
    </>
  );
}
