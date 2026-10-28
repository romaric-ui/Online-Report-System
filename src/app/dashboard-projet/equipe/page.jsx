'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { UserPlus, Copy, Check, Trash2, XCircle, Send } from 'lucide-react';
import AppLayout from '../../components/AppLayout';
import Modal from '../../components/Modal';
import { Alerte, Champ, Chargement, EnTetePage, Pastille, Panneau } from '../../components/app/AppKit';

// Noms de la table RoleEntreprise (« Admin », « Chef chantier »…), comparés en minuscules
const ROLE_LABELS = {
  admin:           'Administrateur',
  'chef chantier': 'Chef de chantier',
  conducteur:      'Conducteur de travaux',
  ouvrier:         'Ouvrier',
};

const STATUT_INVITATION = {
  en_attente: { label: 'En attente', ton: 'attente' },
  acceptee:   { label: 'Acceptée',   ton: 'ok' },
  expiree:    { label: 'Expirée',    ton: 'neutre' },
  annulee:    { label: 'Annulée',    ton: 'alerte' },
};

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
const libelleRole = (nom) => ROLE_LABELS[String(nom || '').toLowerCase()] || nom;
const thCls = 'px-5 py-3 text-left font-data text-[12px] font-medium uppercase tracking-[0.06em] text-app-muted';

export default function EquipePage() {
  const { data: session } = useSession();
  const myId = parseInt(session?.user?.id, 10);

  const [members, setMembers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [invitations, setInvitations] = useState([]);
  const [loadingInvit, setLoadingInvit] = useState(true);
  const [error, setError] = useState('');

  // Modal invitation
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState('');
  const [invSending, setInvSending] = useState(false);
  const [invLien, setInvLien] = useState('');
  const [copied, setCopied] = useState(false);
  const [invError, setInvError] = useState('');

  const fetchMembers = useCallback(async () => {
    setLoadingMembers(true);
    try {
      const res  = await fetch('/api/equipe-projet');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger les membres');
      setMembers(json.data.members);
      setRoles(json.data.roles);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMembers(false);
    }
  }, []);

  const fetchInvitations = useCallback(async () => {
    setLoadingInvit(true);
    try {
      const res  = await fetch('/api/invitations');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur');
      setInvitations(json.data);
    } catch {
      // non critique
    } finally {
      setLoadingInvit(false);
    }
  }, []);

  useEffect(() => {
    fetchMembers();
    fetchInvitations();
  }, [fetchMembers, fetchInvitations]);

  const roleParDefaut = () => {
    const def = roles.find((r) => String(r.nom).toLowerCase() !== 'admin');
    return def ? String(def.id_role_entreprise) : '';
  };

  const ouvrirInvitation = () => {
    setInvEmail('');
    setInvRole(roleParDefaut());
    setInvLien('');
    setInvError('');
    setCopied(false);
    setShowInviteModal(true);
  };

  const handleInviter = async (e) => {
    e.preventDefault();
    setInvError('');
    setInvLien('');
    if (!invEmail || !invRole) { setInvError('L’adresse email et le rôle sont requis.'); return; }
    setInvSending(true);
    try {
      const res  = await fetch('/api/invitations', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ email: invEmail, id_role_entreprise: parseInt(invRole, 10) }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de l’invitation');
      setInvLien(json.data.lien_invitation);
      setInvEmail('');
      fetchInvitations();
    } catch (err) {
      setInvError(err.message);
    } finally {
      setInvSending(false);
    }
  };

  const handleCopier = async () => {
    try {
      await navigator.clipboard.writeText(invLien);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setInvError('Copie impossible : sélectionnez le lien et copiez-le à la main.');
    }
  };

  const handleAnnulerInvitation = async (inv) => {
    if (!window.confirm(`Annuler l’invitation envoyée à ${inv.email} ?`)) return;
    try {
      const res  = await fetch(`/api/invitations/${inv.id_invitation}/cancel`, { method: 'PUT' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur');
      fetchInvitations();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleChangerRole = async (userId, newRoleId) => {
    setError('');
    try {
      const res  = await fetch('/api/equipe-projet', {
        method:  'PUT',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ id_utilisateur: userId, id_role_entreprise: parseInt(newRoleId, 10) }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur');
      fetchMembers();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRetirer = async (userId, nom) => {
    if (!window.confirm(`Retirer ${nom} de l’entreprise ?`)) return;
    setError('');
    try {
      const res  = await fetch(`/api/equipe-projet?id_utilisateur=${userId}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur');
      fetchMembers();
    } catch (err) {
      setError(err.message);
    }
  };

  const invitationsEnAttente = invitations.filter((i) => i.statut === 'en_attente');
  const invitationsPassees   = invitations.filter((i) => i.statut !== 'en_attente');

  const selectRole = (m, isSelf) => (
    <>
      <label htmlFor={`role-${m.id_utilisateur}`} className="sr-only">Rôle de {m.prenom} {m.nom}</label>
      <select
        id={`role-${m.id_utilisateur}`}
        value={m.id_role_entreprise || ''}
        onChange={(e) => handleChangerRole(m.id_utilisateur, e.target.value)}
        disabled={isSelf}
        title={isSelf ? 'Vous ne pouvez pas modifier votre propre rôle' : undefined}
        className="select-neu h-10 py-1.5 w-full md:w-56"
      >
        {roles.map((r) => <option key={r.id_role_entreprise} value={r.id_role_entreprise}>{libelleRole(r.nom)}</option>)}
      </select>
    </>
  );

  const boutonRetirer = (m) => (
    <button
      type="button"
      onClick={() => handleRetirer(m.id_utilisateur, `${m.prenom} ${m.nom}`)}
      aria-label={`Retirer ${m.prenom} ${m.nom} de l’entreprise`}
      title="Retirer de l’entreprise"
      className="w-10 h-10 shrink-0 rounded-lg flex items-center justify-center text-app-faint hover:bg-app-danger-soft hover:text-app-danger transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent"
    >
      <Trash2 className="w-4 h-4" aria-hidden="true" />
    </button>
  );

  return (
    <AppLayout>
      <EnTetePage
        niveau="h1"
        titre="Mon équipe"
        description="Les comptes qui ont accès à l’entreprise : rôles, invitations en cours et historique."
        actions={<button type="button" onClick={ouvrirInvitation} className="btn btn-primary"><UserPlus className="w-4 h-4" aria-hidden="true" /> Inviter un membre</button>}
      />

      {error && (
        <div className="mb-5">
          <Alerte action={<button type="button" onClick={() => setError('')} className="btn btn-soft">Fermer</button>}>{error}</Alerte>
        </div>
      )}

      <div className="space-y-6">
        <Panneau titre="Membres" compteur={loadingMembers ? undefined : members.length} corps={false}>
          {loadingMembers ? (
            <Chargement texte="Chargement des membres…" />
          ) : members.length === 0 ? (
            <p className="px-5 py-8 text-center text-[15px] text-app-muted">Aucun membre pour l’instant. Invitez votre équipe.</p>
          ) : (
            <>
              {/* Tableau (tablette et ordinateur) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-app-subtle border-b border-app-border">
                    <tr>
                      <th scope="col" className={thCls}>Membre</th>
                      <th scope="col" className={thCls}>Rôle</th>
                      <th scope="col" className={thCls}>Membre depuis</th>
                      <th scope="col" className="px-5 py-3"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-app-border">
                    {members.map((m) => {
                      const isSelf = m.id_utilisateur === myId;
                      return (
                        <tr key={m.id_utilisateur}>
                          <td className="px-5 py-3">
                            <p className="text-[15px] font-semibold text-app-text">
                              {m.prenom} {m.nom}
                              {isSelf && <span className="ml-2 font-data text-[12px] font-normal uppercase tracking-[0.06em] text-app-muted">vous</span>}
                            </p>
                            <p className="font-data text-[13px] text-app-muted">{m.email}</p>
                          </td>
                          <td className="px-5 py-3">{selectRole(m, isSelf)}</td>
                          <td className="px-5 py-3 text-[14px] text-app-muted whitespace-nowrap">{fmtDate(m.date_creation || m.created_at)}</td>
                          <td className="px-5 py-3 text-right">{!isSelf && boutonRetirer(m)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Liste (téléphone) */}
              <ul className="md:hidden divide-y divide-app-border">
                {members.map((m) => {
                  const isSelf = m.id_utilisateur === myId;
                  return (
                    <li key={m.id_utilisateur} className="px-5 py-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[15px] font-semibold text-app-text">
                            {m.prenom} {m.nom}
                            {isSelf && <span className="ml-2 font-data text-[12px] font-normal uppercase tracking-[0.06em] text-app-muted">vous</span>}
                          </p>
                          <p className="font-data text-[13px] text-app-muted truncate">{m.email}</p>
                          <p className="text-[13px] text-app-faint">Depuis le {fmtDate(m.date_creation || m.created_at)}</p>
                        </div>
                        {!isSelf && boutonRetirer(m)}
                      </div>
                      {selectRole(m, isSelf)}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Panneau>

        <Panneau titre="Invitations en attente" compteur={loadingInvit ? undefined : invitationsEnAttente.length} corps={false}>
          {loadingInvit ? (
            <Chargement texte="Chargement des invitations…" />
          ) : invitationsEnAttente.length === 0 ? (
            <p className="px-5 py-6 text-center text-[15px] text-app-muted">Aucune invitation en attente.</p>
          ) : (
            <ul className="divide-y divide-app-border">
              {invitationsEnAttente.map((inv) => (
                <li key={inv.id_invitation} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="font-data text-[14px] text-app-text truncate">{inv.email}</p>
                    <p className="text-[14px] text-app-muted">{libelleRole(inv.role_nom)} · expire le {fmtDate(inv.date_expiration)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAnnulerInvitation(inv)}
                    className="btn btn-soft shrink-0"
                  >
                    <XCircle className="w-4 h-4" aria-hidden="true" /> Annuler
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panneau>

        {invitationsPassees.length > 0 && (
          <Panneau titre="Historique des invitations" corps={false}>
            <ul className="divide-y divide-app-border">
              {invitationsPassees.slice(0, 5).map((inv) => {
                const st = STATUT_INVITATION[inv.statut];
                return (
                  <li key={inv.id_invitation} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <p className="font-data text-[14px] text-app-text truncate">{inv.email}</p>
                      <p className="text-[14px] text-app-muted">{libelleRole(inv.role_nom)}</p>
                    </div>
                    <Pastille ton={st?.ton}>{st?.label ?? inv.statut}</Pastille>
                  </li>
                );
              })}
            </ul>
          </Panneau>
        )}
      </div>

      <Modal isOpen={showInviteModal} onClose={() => setShowInviteModal(false)} title="Inviter un membre" size="sm">
        <form onSubmit={handleInviter} className="space-y-4">
          <Alerte>{invError}</Alerte>
          <Champ label="Adresse email" htmlFor="inv-email">
            <input
              id="inv-email"
              type="email"
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
              placeholder="prenom.nom@exemple.com"
              autoComplete="off"
              required
              className="input-neu"
            />
          </Champ>
          <Champ label="Rôle" htmlFor="inv-role" aide="Le rôle définit ce que la personne pourra voir et modifier.">
            <select id="inv-role" value={invRole} onChange={(e) => setInvRole(e.target.value)} required className="select-neu">
              <option value="">Choisir un rôle</option>
              {roles.map((r) => <option key={r.id_role_entreprise} value={r.id_role_entreprise}>{libelleRole(r.nom)}</option>)}
            </select>
          </Champ>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowInviteModal(false)} className="btn btn-soft">{invLien ? 'Fermer' : 'Annuler'}</button>
            <button type="submit" disabled={invSending} className="btn btn-primary">
              <Send className="w-4 h-4" aria-hidden="true" />{invSending ? 'Envoi…' : 'Envoyer l’invitation'}
            </button>
          </div>
        </form>

        {invLien && (
          <div className="mt-5 space-y-3">
            <Alerte ton="succes">Invitation créée. Partagez ce lien par WhatsApp ou par email.</Alerte>
            <p className="rounded-lg border border-app-border bg-app-subtle px-3 py-2 font-data text-[13px] text-app-text break-all select-all">{invLien}</p>
            <button type="button" onClick={handleCopier} className="btn btn-soft">
              {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
              {copied ? 'Lien copié' : 'Copier le lien'}
            </button>
          </div>
        )}
      </Modal>
    </AppLayout>
  );
}
