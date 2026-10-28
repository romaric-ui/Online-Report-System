'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, MessageSquare, Mail, Eye, EyeOff, Reply, Trash2, ChevronDown } from 'lucide-react';
import Modal from '../../components/Modal';
import { Alerte, Champ, Chargement, EnTetePage, EtatVide, GrilleKpi, Kpi, Pastille, useFenetreSaisie } from '../../components/app/AppKit';
import { Avatar, Confirmation, fmtDateHeure, STATUT_MESSAGE } from '../../components/admin/AdminKit';
import { rafraichirCompteursAdmin } from '../../components/admin/AdminLayout';

const FILTRES = [{ value: '', label: 'Tous' }, ...Object.entries(STATUT_MESSAGE).map(([value, s]) => ({ value, label: s.label }))];
const auteur = (m) => `${m.prenom || ''} ${m.nom || ''}`.trim() || 'Visiteur';

export default function AdminMessagesPage() {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [succes, setSucces] = useState('');
  const [filtre, setFiltre] = useState('');
  const [search, setSearch] = useState('');
  const [ouverts, setOuverts] = useState({});
  const [enCours, setEnCours] = useState(null); // id du message en cours de mise à jour

  const [cible, setCible] = useState(null); // message à qui répondre
  const [reponse, setReponse] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [envoiErreur, setEnvoiErreur] = useState('');
  const fenetreReponse = useFenetreSaisie('Abandonner la réponse en cours ?');

  const [aSupprimer, setASupprimer] = useState(null);
  const [suppression, setSuppression] = useState(false);
  const [suppressionErreur, setSuppressionErreur] = useState('');

  const charger = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/admin/messages');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger les messages');
      setMessages(json.data?.messages || []);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { charger(); }, [charger]);

  const filtres = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter((m) =>
      (!filtre || m.statut === filtre)
      && (!q || [m.sujet, m.contenu, m.nom, m.prenom, m.email].some((v) => (v || '').toLowerCase().includes(q))));
  }, [messages, filtre, search]);

  const kpi = {
    total: messages.length,
    non_lu: messages.filter((m) => m.statut === 'non_lu').length,
    lu: messages.filter((m) => m.statut === 'lu').length,
    repondu: messages.filter((m) => m.statut === 'repondu').length,
  };

  const changerStatut = async (m, statut) => {
    setEnCours(m.id_message);
    setError('');
    setSucces('');
    try {
      const res = await fetch('/api/admin/messages', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_message: m.id_message, statut }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Le statut n’a pas pu être modifié.');
      setMessages((liste) => liste.map((x) => (x.id_message === m.id_message ? { ...x, statut } : x)));
      rafraichirCompteursAdmin();
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setEnCours(null);
    }
  };

  const ouvrirReponse = (m) => {
    setSucces('');
    setCible(m);
    setReponse('');
    setEnvoiErreur('');
    fenetreReponse.ouvrir();
  };

  const { onModifie } = fenetreReponse;
  useEffect(() => { onModifie(reponse.trim() !== ''); }, [reponse, onModifie]);

  const fermerReponse = () => { if (!envoi) fenetreReponse.fermer(); };

  const envoyerReponse = async (e) => {
    e.preventDefault();
    if (!reponse.trim()) {
      setEnvoiErreur('Écrivez une réponse avant de l’envoyer.');
      return;
    }
    setEnvoi(true);
    setEnvoiErreur('');
    try {
      const res = await fetch('/api/admin/messages/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_message: cible.id_message, reponse: reponse.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'La réponse n’a pas pu être envoyée.');
      fenetreReponse.terminer();
      setSucces(`Réponse envoyée à ${cible.email}.`);
      await charger();
      rafraichirCompteursAdmin();
    } catch (err) {
      setEnvoiErreur(err.message || 'Erreur inattendue');
    } finally {
      setEnvoi(false);
    }
  };

  const supprimer = async () => {
    setSuppression(true);
    setSuppressionErreur('');
    try {
      const res = await fetch(`/api/admin/messages?id_message=${aSupprimer.id_message}`, { method: 'DELETE' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Le message n’a pas pu être supprimé.');
      setMessages((liste) => liste.filter((x) => x.id_message !== aSupprimer.id_message));
      setSucces('Message supprimé.');
      setASupprimer(null);
      rafraichirCompteursAdmin();
    } catch (err) {
      setSuppressionErreur(err.message || 'Erreur inattendue');
    } finally {
      setSuppression(false);
    }
  };

  return (
    <>
      <EnTetePage niveau="h1" titre="Messages" description="Messages envoyés par les utilisateurs depuis la plateforme." />

      {error && <div className="mb-6"><Alerte action={<button type="button" onClick={charger} className="btn btn-soft">Réessayer</button>}>{error}</Alerte></div>}
      {succes && <div className="mb-6"><Alerte ton="succes">{succes}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement des messages…" />
      ) : (
        <>
          <GrilleKpi>
            <Kpi icone={MessageSquare} label="Messages" valeur={kpi.total} />
            <Kpi icone={Mail} label="Non lus" valeur={kpi.non_lu} ton={kpi.non_lu > 0 ? 'accent' : 'neutre'} />
            <Kpi icone={Eye} label="Lus" valeur={kpi.lu} />
            <Kpi icone={Reply} label="Répondus" valeur={kpi.repondu} ton="ok" />
          </GrilleKpi>

          <div className="flex flex-col lg:flex-row lg:items-center gap-3 mb-6">
            <div role="group" aria-label="Filtrer par statut" className="flex flex-wrap gap-2">
              {FILTRES.map((f) => (
                <button key={f.value || 'tous'} type="button" onClick={() => setFiltre(f.value)} aria-pressed={filtre === f.value}
                  className={`h-10 px-4 rounded-full border text-[15px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent ${
                    filtre === f.value ? 'border-app-text bg-app-text text-app-bg' : 'border-app-border text-app-muted hover:text-app-text hover:border-app-border-strong'
                  }`}>
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative flex-1 lg:max-w-sm lg:ml-auto">
              <label htmlFor="adm-m-search" className="sr-only">Rechercher un message</label>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-faint" aria-hidden="true" />
              <input id="adm-m-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Sujet, contenu ou auteur" className="input-neu pl-10" />
            </div>
          </div>

          {filtres.length === 0 ? (
            search || filtre ? (
              <EtatVide icone={Search} titre="Aucun message trouvé" texte="Modifiez la recherche ou le filtre."
                action={<button type="button" onClick={() => { setSearch(''); setFiltre(''); }} className="btn btn-soft">Effacer les filtres</button>} />
            ) : (
              <EtatVide icone={MessageSquare} titre="Aucun message" texte="Les messages envoyés par les utilisateurs apparaîtront ici." />
            )
          ) : (
            <ul className="space-y-4">
              {filtres.map((m) => {
                const st = STATUT_MESSAGE[m.statut] || { label: m.statut || 'Inconnu', ton: 'neutre' };
                const long = (m.contenu || '').length > 240;
                const ouvert = !!ouverts[m.id_message];
                const occupe = enCours === m.id_message;
                return (
                  <li key={m.id_message} className="rounded-xl bg-app-surface border border-app-border p-5">
                    <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Avatar prenom={m.prenom} nom={m.nom} />
                        <div className="min-w-0">
                          <p className="text-[15px] font-semibold text-app-text truncate">{auteur(m)}</p>
                          <p className="font-data text-[13px] text-app-muted truncate">{m.email || 'Sans email'}</p>
                        </div>
                      </div>
                      <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                        <Pastille ton={st.ton}>{st.label}</Pastille>
                        <span className="font-data text-[13px] text-app-faint">{fmtDateHeure(m.date_creation)}</span>
                      </div>
                    </div>

                    <h2 className="mt-4 text-[17px] font-semibold text-app-text">{m.sujet || 'Sans sujet'}</h2>
                    <p className={`mt-1 text-[15px] text-app-muted whitespace-pre-wrap break-words ${long && !ouvert ? 'line-clamp-3' : ''}`}>{m.contenu}</p>
                    {long && (
                      <button type="button" onClick={() => setOuverts((o) => ({ ...o, [m.id_message]: !ouvert }))} aria-expanded={ouvert}
                        className="mt-1 inline-flex items-center gap-1 text-[14px] font-semibold text-app-accent-text hover:underline">
                        {ouvert ? 'Voir moins' : 'Voir tout'}
                        <ChevronDown className={`w-4 h-4 transition-transform ${ouvert ? 'rotate-180' : ''}`} aria-hidden="true" />
                      </button>
                    )}

                    {m.reponse && (
                      <div className="mt-4 rounded-lg border border-app-border bg-app-subtle p-4">
                        <p className="font-data text-[12px] uppercase tracking-[0.08em] text-app-faint">Votre réponse</p>
                        <p className="mt-1 text-[15px] text-app-text whitespace-pre-wrap break-words">{m.reponse}</p>
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2">
                      {m.statut !== 'repondu' && m.email && (
                        <button type="button" onClick={() => ouvrirReponse(m)} className="btn btn-primary">
                          <Reply className="w-4 h-4" aria-hidden="true" /> Répondre
                        </button>
                      )}
                      {m.statut === 'non_lu' && (
                        <button type="button" onClick={() => changerStatut(m, 'lu')} disabled={occupe} className="btn btn-soft">
                          <Eye className="w-4 h-4" aria-hidden="true" /> Marquer comme lu
                        </button>
                      )}
                      {m.statut === 'lu' && (
                        <button type="button" onClick={() => changerStatut(m, 'non_lu')} disabled={occupe} className="btn btn-soft">
                          <EyeOff className="w-4 h-4" aria-hidden="true" /> Marquer comme non lu
                        </button>
                      )}
                      <button type="button" onClick={() => { setSucces(''); setSuppressionErreur(''); setASupprimer(m); }} className="btn btn-soft sm:ml-auto">
                        <Trash2 className="w-4 h-4" aria-hidden="true" /> Supprimer
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <Modal isOpen={fenetreReponse.ouvert} onClose={fermerReponse} title="Répondre au message" size="lg">
        {cible && (
          <form onSubmit={envoyerReponse} noValidate className="space-y-4">
            <Alerte>{envoiErreur}</Alerte>
            <div className="rounded-lg border border-app-border bg-app-subtle p-4">
              <p className="text-[14px] text-app-muted">
                <strong className="text-app-text">{auteur(cible)}</strong> · <span className="font-data">{cible.email}</span>
              </p>
              <p className="mt-2 text-[15px] font-semibold text-app-text">{cible.sujet || 'Sans sujet'}</p>
              <p className="mt-1 text-[15px] text-app-muted whitespace-pre-wrap break-words max-h-40 overflow-y-auto">{cible.contenu}</p>
            </div>
            <Champ label="Votre réponse" htmlFor="adm-m-reponse" aide="Envoyée par email ; la personne est aussi notifiée dans l’application.">
              <textarea id="adm-m-reponse" rows={7} value={reponse} onChange={(e) => { setReponse(e.target.value); setEnvoiErreur(''); }}
                maxLength={5000} className="textarea-neu" autoFocus />
            </Champ>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2">
              <button type="button" onClick={fermerReponse} disabled={envoi} className="btn btn-soft">Annuler</button>
              <button type="submit" disabled={envoi} className="btn btn-primary">
                <Mail className="w-4 h-4" aria-hidden="true" /> {envoi ? 'Envoi…' : 'Envoyer la réponse'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {aSupprimer && (
        <Confirmation isOpen onClose={() => setASupprimer(null)} titre="Supprimer le message" libelle="Supprimer" danger
          enCours={suppression} erreur={suppressionErreur} onConfirmer={supprimer}>
          <p><strong className="text-app-text">{aSupprimer.sujet || 'Sans sujet'}</strong> · {auteur(aSupprimer)}</p>
          <p>Le message sera supprimé définitivement.</p>
        </Confirmation>
      )}
    </>
  );
}
