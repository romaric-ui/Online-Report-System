'use client';
// Actions de l'en-tête d'un chantier : « Modifier » (FormulaireChantier), menu « Statut » (démarrer,
// pause, reprise, fin, annulation, réouverture), historique des modifications et bandeau de pause.
// Règles partagées avec l'API : lib/chantier-statut.js.
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, History, PauseCircle, Pencil } from 'lucide-react';
import Modal from '../Modal';
import { Alerte, Champ, EtatVide, Chargement, useDroits, useFenetreSaisie } from '../app/AppKit';
import FormulaireChantier from './FormulaireChantier';
import {
  ACTIONS_STATUT, LIBELLES_ACTIONS, LIBELLES_CHAMPS, MOTIFS_PAUSE, actionsPossibles, estClos,
} from '../../../../lib/chantier-statut';
import { jourDecale, jourLocal } from '../../../../lib/dates';

const STATUTS = { planifie: 'Planifié', en_cours: 'En cours', en_pause: 'En pause', termine: 'Terminé', annule: 'Annulé' };

const dateFr = (d) => (d ? new Date(`${jourLocal(d)}T12:00:00`).toLocaleDateString('fr-FR') : '—');
const nomDe = (prenom, nom) => [prenom, nom].filter(Boolean).join(' ') || 'Compte inconnu';

// Valeur lisible d'un changement de l'historique
function valeurLisible(champ, v) {
  if (v === null || v === undefined || v === '') return 'vide';
  if (champ === 'statut') return STATUTS[v] || v;
  if (champ === 'motif_pause') return MOTIFS_PAUSE[v] || v;
  if (champ.startsWith('date_') || champ === 'reprise_prevue') return dateFr(v);
  return v;
}

// Texte de confirmation des actions sans saisie
const CONFIRMATIONS = {
  demarrer: 'Le chantier passe en cours. S’il démarre avant la date prévue, la date de début devient aujourd’hui.',
  terminer: 'Le chantier passe en Terminé, avec la fin réelle à aujourd’hui. Il ne pourra plus être modifié, sauf réouverture par l’administrateur.',
  annuler: 'Le chantier passe en Annulé. Ses données sont conservées ; il ne pourra plus être modifié, sauf réouverture.',
  rouvrir: 'Le chantier repasse en cours et redevient modifiable.',
};

/** Bandeau affiché sous l'en-tête pendant une pause. */
export function BandeauPause({ chantier }) {
  const pause = chantier?.statut === 'en_pause' ? chantier.pause : null;
  if (!pause) return null;
  return (
    <div role="status" className="mt-4 flex gap-3 rounded-lg px-4 py-3 text-[15px] leading-snug bg-[var(--st-attente-bg)] text-[var(--st-attente-fg)]">
      <PauseCircle className="w-5 h-5 shrink-0 mt-px" aria-hidden="true" />
      <p>
        <strong>En pause depuis le {dateFr(pause.debut)}</strong> : {MOTIFS_PAUSE[pause.motif] || pause.motif}
        {pause.detail ? `, ${pause.detail}` : ''}.
        {pause.reprise_prevue ? ` Reprise prévue le ${dateFr(pause.reprise_prevue)}.` : ''} Pas de pointage pendant la pause.
      </p>
    </div>
  );
}

async function envoyer(url, options) {
  const res = await fetch(url, options);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) throw new Error(json.error?.message || 'Action impossible');
  return json.data;
}

function FormulairePause({ onValider, onAnnuler, onModifie, enCours }) {
  const [motif, setMotif] = useState('');
  const [detail, setDetail] = useState('');
  const [reprise, setReprise] = useState('');
  useEffect(() => { onModifie?.(Boolean(motif || detail || reprise)); }, [motif, detail, reprise, onModifie]);
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); onValider({ motif, detail, reprise_prevue: reprise || null }); }}>
      <p className="text-[15px] text-app-muted">
        Pendant la pause, aucun pointage n’est possible et le rappel du journal est coupé. Le journal reste ouvert pour noter une visite ou un constat. L’équipe affectée est prévenue.
      </p>
      <Champ label="Motif *" htmlFor="pause-motif">
        <select id="pause-motif" value={motif} onChange={(e) => setMotif(e.target.value)} className="select-neu" required>
          <option value="">Sélectionner</option>
          {Object.entries(MOTIFS_PAUSE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </Champ>
      <Champ label={motif === 'autre' ? 'Précision *' : 'Précision'} htmlFor="pause-detail">
        <input id="pause-detail" value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={255} className="input-neu" required={motif === 'autre'} />
      </Champ>
      <Champ label="Reprise prévue" htmlFor="pause-reprise" aide="Facultatif. Indicatif : la reprise se fait par le bouton Statut.">
        <input id="pause-reprise" type="date" value={reprise} min={jourDecale(1)} onChange={(e) => setReprise(e.target.value)} className="input-neu" />
      </Champ>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" onClick={onAnnuler} className="btn btn-soft">Annuler</button>
        <button type="submit" disabled={enCours} className="btn btn-primary">{enCours ? 'Enregistrement…' : 'Mettre en pause'}</button>
      </div>
    </form>
  );
}

function FenetreHistorique({ chantierId, ouvert, onFermer }) {
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState('');
  useEffect(() => {
    if (!ouvert) return;
    setDonnees(null); setErreur('');
    envoyer(`/api/chantiers/${chantierId}/historique`).then(setDonnees).catch((e) => setErreur(e.message));
  }, [ouvert, chantierId]);

  return (
    <Modal isOpen={ouvert} onClose={onFermer} title="Historique du chantier" size="lg">
      <Alerte>{erreur}</Alerte>
      {!donnees && !erreur && <Chargement />}
      {donnees && !donnees.historique.length && <EtatVide titre="Aucune modification" texte="Les modifications et changements de statut apparaîtront ici." />}
      {donnees && donnees.historique.length > 0 && (
        <ol className="space-y-4">
          {donnees.historique.map((h) => (
            <li key={h.id_historique} className="rounded-lg border border-app-border p-4">
              <p className="text-[15px] font-semibold text-app-text">
                {LIBELLES_ACTIONS[h.action] || h.action}
                <span className="font-normal text-app-muted"> · {nomDe(h.prenom, h.nom)} · {new Date(h.modifie_le).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</span>
              </p>
              {h.changements.length > 0 && (
                <ul className="mt-2 space-y-1 text-[15px] text-app-muted">
                  {h.changements.map((c) => (
                    <li key={c.champ}>
                      {LIBELLES_CHAMPS[c.champ] || c.champ} : {c.avant !== null && <><span className="line-through">{valeurLisible(c.champ, c.avant)}</span> → </>}
                      <span className="text-app-text">{valeurLisible(c.champ, c.apres)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}

/**
 * Boutons de l'en-tête. `chantier` : réponse de GET /api/chantiers/[id] (avec pause et nb_modifications) ;
 * `recharger` : relit le chantier après une action (ChantierContext).
 */
export default function ActionsChantier({ chantier, recharger }) {
  const peut = useDroits();
  const edition = useFenetreSaisie('Abandonner les modifications du chantier ?');
  const pauseFenetre = useFenetreSaisie('Abandonner la mise en pause ?');
  const [menuOuvert, setMenuOuvert] = useState(false);
  const [confirmation, setConfirmation] = useState(null); // action en attente de confirmation
  const [decalerFin, setDecalerFin] = useState(true);
  const [historiqueOuvert, setHistoriqueOuvert] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState('');
  const menuRef = useRef(null);

  // Menu fermé au clic à côté ou avec Échap
  useEffect(() => {
    if (!menuOuvert) return;
    const clic = (e) => { if (!menuRef.current?.contains(e.target)) setMenuOuvert(false); };
    const touche = (e) => { if (e.key === 'Escape') setMenuOuvert(false); };
    document.addEventListener('mousedown', clic);
    document.addEventListener('keydown', touche);
    return () => { document.removeEventListener('mousedown', clic); document.removeEventListener('keydown', touche); };
  }, [menuOuvert]);

  if (!chantier) return null;
  const actions = actionsPossibles(chantier.statut, peut);
  const modifiable = peut('gererChantier') && !estClos(chantier.statut);
  const nb = Number(chantier.nb_modifications) || 0;

  const changerStatut = async (action, extra = {}) => {
    setEnCours(true); setErreur('');
    try {
      await envoyer(`/api/chantiers/${chantier.id_chantier}/statut`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }),
      });
      setConfirmation(null);
      pauseFenetre.terminer();
      await recharger();
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnCours(false);
    }
  };

  const choisir = (action) => {
    setMenuOuvert(false); setErreur('');
    if (action === 'pause') pauseFenetre.ouvrir();
    else { setDecalerFin(true); setConfirmation(action); }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {modifiable && (
        <button type="button" onClick={edition.ouvrir} className="btn btn-soft">
          <Pencil className="w-4 h-4" aria-hidden="true" /> Modifier
        </button>
      )}

      {actions.length > 0 && (
        <div className="relative" ref={menuRef}>
          <button type="button" onClick={() => setMenuOuvert((o) => !o)} aria-expanded={menuOuvert} aria-haspopup="menu" className="btn btn-soft">
            Statut <ChevronDown className="w-4 h-4" aria-hidden="true" />
          </button>
          {menuOuvert && (
            <ul role="menu" className="absolute right-0 z-20 mt-1 min-w-[15rem] rounded-lg border border-app-border bg-app-surface py-1">
              {actions.map((a) => (
                <li key={a} role="none">
                  <button
                    type="button" role="menuitem" onClick={() => choisir(a)}
                    className={`w-full text-left px-4 h-11 text-[15px] hover:bg-app-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-app-accent ${a === 'annuler' ? 'text-app-danger' : 'text-app-text'}`}
                  >
                    {ACTIONS_STATUT[a].libelle}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <button type="button" onClick={() => setHistoriqueOuvert(true)} className="inline-flex items-center gap-1.5 h-11 px-2 text-[15px] text-app-muted hover:text-app-text rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent">
        <History className="w-4 h-4" aria-hidden="true" /> {nb > 0 ? `Modifié ${nb} fois` : 'Historique'}
      </button>

      <Modal isOpen={edition.ouvert} onClose={edition.fermer} title="Modifier le chantier" size="xl">
        <FormulaireChantier
          chantier={chantier}
          onModifie={edition.onModifie}
          onCancel={edition.fermer}
          onSaved={async () => { edition.terminer(); await recharger(); }}
        />
      </Modal>

      <Modal isOpen={pauseFenetre.ouvert} onClose={pauseFenetre.fermer} title="Mettre le chantier en pause">
        <div className="space-y-4">
          <Alerte>{erreur}</Alerte>
          <FormulairePause
            enCours={enCours}
            onModifie={pauseFenetre.onModifie}
            onAnnuler={pauseFenetre.fermer}
            onValider={(donnees) => changerStatut('pause', donnees)}
          />
        </div>
      </Modal>

      <Modal isOpen={Boolean(confirmation)} onClose={() => setConfirmation(null)} title={confirmation ? ACTIONS_STATUT[confirmation].libelle : ''}>
        {confirmation && (
          <div className="space-y-5">
            {confirmation === 'reprendre' ? (
              <>
                <p className="text-[15px] text-app-muted">Le chantier repasse en cours : le pointage redevient possible.</p>
                {chantier.date_fin_prevue && chantier.pause && (
                  <label className="flex items-start gap-3 text-[15px] text-app-text">
                    <input type="checkbox" checked={decalerFin} onChange={(e) => setDecalerFin(e.target.checked)} className="mt-1 h-5 w-5 accent-[var(--app-accent)]" />
                    <span>
                      Repousser la fin prévue ({dateFr(chantier.date_fin_prevue)}) de la durée de la pause, depuis le {dateFr(chantier.pause.debut)}
                    </span>
                  </label>
                )}
              </>
            ) : (
              <p className="text-[15px] text-app-muted">{CONFIRMATIONS[confirmation]}</p>
            )}
            <Alerte>{erreur}</Alerte>
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setConfirmation(null)} className="btn btn-soft">Retour</button>
              <button
                type="button" disabled={enCours}
                onClick={() => changerStatut(confirmation, confirmation === 'reprendre' ? { decaler_fin: decalerFin } : {})}
                className={confirmation === 'annuler' ? 'btn btn-danger' : 'btn btn-primary'}
              >
                {enCours ? 'Enregistrement…' : ACTIONS_STATUT[confirmation].libelle}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <FenetreHistorique chantierId={chantier.id_chantier} ouvert={historiqueOuvert} onFermer={() => setHistoriqueOuvert(false)} />
    </div>
  );
}
