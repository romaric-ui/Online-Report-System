'use client';

import { use, useCallback, useEffect, useState } from 'react';
import {
  Package, Plus, AlertTriangle, Clock, Pencil, Trash2, History,
  ArrowDownCircle, ArrowUpCircle, ShieldCheck,
} from 'lucide-react';
import Modal from '../../../../components/Modal';
import { Alerte, Champ, Chargement, EnTetePage, EtatVide, dateSaisie, useDroits } from '../../../../components/app/AppKit';
import { Etiquette, NavHse, Pastille } from '../../../../components/chantier/HseKit';

// ─── Constantes ───────────────────────────────────────────────────────────────

const CATEGORIE_LABELS = {
  epi:                   'EPI',
  extincteur:            'Extincteur',
  signalisation:         'Signalisation',
  premier_secours:       'Premiers secours',
  protection_collective: 'Protection collective',
  autre:                 'Autre',
};

const ETATS = {
  neuf:         { label: 'Neuf',        ton: 'ok' },
  bon:          { label: 'Bon',         ton: 'neutre' },
  usage:        { label: 'Usagé',       ton: 'neutre' },
  a_remplacer:  { label: 'À remplacer', ton: 'attente' },
  hors_service: { label: 'Hors service', ton: 'alerte' },
};

const RESULTATS = {
  conforme:     { label: 'Conforme',     ton: 'ok' },
  non_conforme: { label: 'Non conforme', ton: 'alerte' },
  a_surveiller: { label: 'À surveiller', ton: 'attente' },
};

const MOUVEMENT_LABELS = {
  entree:    'Entrée',
  sortie:    'Sortie',
  transfert: 'Transfert',
  rebut:     'Rebut',
};

const ALERTES_VIDES = { ruptures: 0, verificationsDs: 0, perimes: 0 };

const FORM_VIDE = {
  nom_article: '', categorie: 'epi', quantite: '', quantite_min: '0',
  unite: 'unité', emplacement: '', etat: 'bon', date_peremption: '',
  frequence_verification_jours: '90', notes: '',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR');
}

function isOverdue(dateStr) {
  if (!dateStr) return false;
  return new Date(dateStr) <= new Date();
}

function isSoonExpiry(dateStr) {
  if (!dateStr) return false;
  const limit = new Date();
  limit.setDate(limit.getDate() + 30);
  return new Date(dateStr) <= limit && new Date(dateStr) > new Date();
}

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** Champs d'un article, communs à l'ajout et à la modification. */
function ChampsArticle({ valeurs, setValeurs, avecQuantite }) {
  const set = (field) => (e) => setValeurs((v) => ({ ...v, [field]: e.target.value }));
  return (
    <>
      <Champ label="Nom de l’article *" htmlFor="a-nom">
        <input id="a-nom" required value={valeurs.nom_article || ''} onChange={set('nom_article')} placeholder="Ex. : casque de chantier" className="input-neu" />
      </Champ>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ label="Catégorie *" htmlFor="a-cat">
          <select id="a-cat" required value={valeurs.categorie || 'autre'} onChange={set('categorie')} className="select-neu">
            {Object.entries(CATEGORIE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Champ>
        <Champ label="État" htmlFor="a-etat">
          <select id="a-etat" value={valeurs.etat || 'bon'} onChange={set('etat')} className="select-neu">
            {Object.entries(ETATS).map(([v, e]) => <option key={v} value={v}>{e.label}</option>)}
          </select>
        </Champ>
      </div>
      <div className={`grid gap-4 ${avecQuantite ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {avecQuantite && (
          <Champ label="Quantité *" htmlFor="a-qte">
            <input id="a-qte" type="number" min="0" required value={valeurs.quantite} onChange={set('quantite')} className="input-neu" />
          </Champ>
        )}
        <Champ label="Quantité min." htmlFor="a-min">
          <input id="a-min" type="number" min="0" value={valeurs.quantite_min ?? ''} onChange={set('quantite_min')} className="input-neu" />
        </Champ>
        <Champ label="Unité" htmlFor="a-unite">
          <input id="a-unite" value={valeurs.unite || ''} onChange={set('unite')} className="input-neu" />
        </Champ>
      </div>
      <Champ label="Emplacement" htmlFor="a-empl">
        <input id="a-empl" value={valeurs.emplacement || ''} onChange={set('emplacement')} placeholder="Ex. : armoire vestiaire A" className="input-neu" />
      </Champ>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ label="Date de péremption" htmlFor="a-perim">
          <input id="a-perim" type="date" value={valeurs.date_peremption || ''} onChange={set('date_peremption')} className="input-neu" />
        </Champ>
        <Champ label="Vérification tous les (jours)" htmlFor="a-freq">
          <input id="a-freq" type="number" min="1" value={valeurs.frequence_verification_jours || ''} onChange={set('frequence_verification_jours')} className="input-neu" />
        </Champ>
      </div>
      <Champ label="Notes" htmlFor="a-notes">
        <textarea id="a-notes" rows={2} value={valeurs.notes || ''} onChange={set('notes')} className="textarea-neu" />
      </Champ>
    </>
  );
}

function BoutonIcone({ label, onClick, icone: Icone, danger = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`w-10 h-10 inline-flex items-center justify-center rounded-lg text-app-faint transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent ${danger ? 'hover:bg-app-danger-soft hover:text-app-danger' : 'hover:bg-app-hover hover:text-app-text'}`}
    >
      <Icone className="w-[18px] h-[18px]" aria-hidden="true" />
    </button>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function StockSecuritePage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  // Consultation pour tous ; mouvements, vérifications et modifications pour l'admin et le chef de chantier
  const gerer = useDroits()('gererChantier');

  const [stock, setStock]     = useState([]);
  const [alertes, setAlertes] = useState(ALERTES_VIDES);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const [saving, setSaving]   = useState(false);

  const [filterCat, setFilterCat]   = useState('');
  const [filterEtat, setFilterEtat] = useState('');

  // Fenêtre ouverte : { type: 'ajout'|'entree'|'sortie'|'verif'|'historique'|'edit'|'delete', article }
  const [modal, setModal]               = useState(null);
  const [modalData, setModalData]       = useState({});
  const [modalError, setModalError]     = useState('');
  const [modalHistory, setModalHistory] = useState(null);

  const loadStock = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (filterCat)  params.set('categorie', filterCat);
      if (filterEtat) params.set('etat', filterEtat);
      const res  = await fetch(`/api/chantiers/${id}/securite/stock?${params}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger le stock');
      setStock(json.data.stock || []);
      setAlertes(json.data.alertes || ALERTES_VIDES);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id, filterCat, filterEtat]);

  useEffect(() => { loadStock(); }, [loadStock]);

  const ouvrir = (type, article = null, data = {}) => {
    setModal({ type, article });
    setModalData(data);
    setModalError('');
  };
  const fermer = () => { setModal(null); setModalData({}); setModalHistory(null); };

  // Envoie la fenêtre en cours, recharge le stock et ferme en cas de succès
  const envoyer = async (url, method, body) => {
    setSaving(true);
    setModalError('');
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de l’enregistrement');
      fermer();
      await loadStock();
    } catch (err) {
      setModalError(err.message || 'Erreur inattendue');
    } finally {
      setSaving(false);
    }
  };

  const base = `/api/chantiers/${id}/securite/stock`;

  const handleAdd = (e) => { e.preventDefault(); envoyer(base, 'POST', modalData); };
  const handleEdit = (e) => { e.preventDefault(); envoyer(base, 'PUT', { id_stock: modal.article.id_stock, ...modalData }); };
  const handleMouvement = (e) => { e.preventDefault(); envoyer(`${base}/${modal.article.id_stock}/mouvements`, 'POST', { ...modalData, type_mouvement: modal.type }); };
  const handleVerif = (e) => { e.preventDefault(); envoyer(`${base}/${modal.article.id_stock}/verifications`, 'POST', modalData); };
  const handleDelete = () => envoyer(`${base}?id_stock=${modal.article.id_stock}`, 'DELETE');

  const openHistorique = async (article) => {
    ouvrir('historique', article);
    try {
      const [resV, resM] = await Promise.all([
        fetch(`${base}/${article.id_stock}/verifications`),
        fetch(`${base}/${article.id_stock}/mouvements`),
      ]);
      const [jV, jM] = await Promise.all([resV.json(), resM.json()]);
      setModalHistory({ verifs: jV.success ? jV.data : [], mouvements: jM.success ? jM.data : [] });
    } catch {
      setModalError('Impossible de charger l’historique');
      setModalHistory({ verifs: [], mouvements: [] });
    }
  };

  const ouvrirEdition = (a) => ouvrir('edit', a, {
    nom_article: a.nom_article, categorie: a.categorie, quantite_min: a.quantite_min, unite: a.unite,
    emplacement: a.emplacement || '', etat: a.etat, date_peremption: dateSaisie(a.date_peremption),
    frequence_verification_jours: a.frequence_verification_jours, notes: a.notes || '',
  });

  const setData = (field) => (e) => setModalData((d) => ({ ...d, [field]: e.target.value }));
  const nomArticle = modal?.article?.nom_article;
  const filtre = filterCat || filterEtat;

  const piedFenetre = (libelle, libelleEnCours) => (
    <div className="flex justify-end gap-3 pt-2">
      <button type="button" onClick={fermer} className="btn btn-soft">Annuler</button>
      <button type="submit" disabled={saving} className="btn btn-primary">{saving ? libelleEnCours : libelle}</button>
    </div>
  );

  return (
    <>
      <NavHse id={id} />
      <EnTetePage
        titre="Stock sécurité"
        description="EPI, extincteurs, signalisation et premiers secours présents sur le chantier."
        actions={gerer && <button type="button" onClick={() => ouvrir('ajout', null, { ...FORM_VIDE })} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Ajouter un article</button>}
      />

      {(alertes.ruptures > 0 || alertes.verificationsDs > 0 || alertes.perimes > 0) && (
        <ul className="mb-5 rounded-xl border border-app-border bg-app-surface divide-y divide-app-border" aria-label="Alertes de stock">
          {alertes.ruptures > 0 && (
            <li className="flex items-center gap-3 px-5 py-3 text-[15px] text-app-text">
              <AlertTriangle className="w-4 h-4 text-app-danger shrink-0" aria-hidden="true" />
              {pluriel(alertes.ruptures, 'article')} en rupture (quantité au minimum ou en dessous)
            </li>
          )}
          {alertes.verificationsDs > 0 && (
            <li className="flex items-center gap-3 px-5 py-3 text-[15px] text-app-text">
              <Clock className="w-4 h-4 text-app-danger shrink-0" aria-hidden="true" />
              {pluriel(alertes.verificationsDs, 'vérification')} en retard
            </li>
          )}
          {alertes.perimes > 0 && (
            <li className="flex items-center gap-3 px-5 py-3 text-[15px] text-app-text">
              <AlertTriangle className="w-4 h-4 text-app-danger shrink-0" aria-hidden="true" />
              {pluriel(alertes.perimes, 'article')} périmé{alertes.perimes > 1 ? 's' : ''}
            </li>
          )}
        </ul>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-5">
        <div className="sm:w-56">
          <label htmlFor="f-cat" className="sr-only">Filtrer par catégorie</label>
          <select id="f-cat" value={filterCat} onChange={(e) => setFilterCat(e.target.value)} className="select-neu">
            <option value="">Toutes les catégories</option>
            {Object.entries(CATEGORIE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="sm:w-48">
          <label htmlFor="f-etat" className="sr-only">Filtrer par état</label>
          <select id="f-etat" value={filterEtat} onChange={(e) => setFilterEtat(e.target.value)} className="select-neu">
            <option value="">Tous les états</option>
            {Object.entries(ETATS).map(([v, e]) => <option key={v} value={v}>{e.label}</option>)}
          </select>
        </div>
        <span className="sm:ml-auto font-data text-[13px] text-app-muted">{pluriel(stock.length, 'article')}</span>
      </div>

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement du stock…" />
      ) : stock.length === 0 ? (
        filtre ? (
          <EtatVide icone={Package} titre="Aucun article ne correspond" texte="Modifiez la catégorie ou l’état choisi."
            action={<button type="button" onClick={() => { setFilterCat(''); setFilterEtat(''); }} className="btn btn-soft">Effacer les filtres</button>} />
        ) : (
          <EtatVide icone={Package} titre="Aucun article en stock" texte="Ajoutez les EPI et équipements de sécurité pour suivre leurs quantités, vérifications et péremptions."
            action={gerer && <button type="button" onClick={() => ouvrir('ajout', null, { ...FORM_VIDE })} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Ajouter un article</button>} />
        )
      ) : (
        <div className="rounded-xl border border-app-border bg-app-surface overflow-x-auto">
          <table className="w-full text-[15px]">
            <thead>
              <tr className="bg-app-subtle border-b border-app-border text-left text-[13px] font-semibold uppercase tracking-[0.06em] text-app-muted">
                <th scope="col" className="px-5 py-3">Article</th>
                <th scope="col" className="px-3 py-3 text-right">Quantité</th>
                <th scope="col" className="px-3 py-3 hidden md:table-cell">Emplacement</th>
                <th scope="col" className="px-3 py-3">État</th>
                <th scope="col" className="px-3 py-3 hidden lg:table-cell">Vérification</th>
                <th scope="col" className="px-3 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-app-border">
              {stock.map((a) => {
                const rupture    = a.quantite <= a.quantite_min;
                const verifDue   = isOverdue(a.date_prochaine_verification);
                const perime     = isOverdue(a.date_peremption);
                const soonExpiry = isSoonExpiry(a.date_peremption);
                return (
                  <tr key={a.id_stock} className="align-top">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-app-text">{a.nom_article}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <Etiquette>{CATEGORIE_LABELS[a.categorie] || a.categorie}</Etiquette>
                        {perime && <Pastille ton="alerte">Périmé</Pastille>}
                        {!perime && soonExpiry && <Pastille ton="attente">Expire bientôt</Pastille>}
                      </div>
                      {a.notes && <p className="mt-1 text-[13px] text-app-faint truncate max-w-[220px]">{a.notes}</p>}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <p className={`font-data font-semibold ${rupture ? 'text-app-danger' : 'text-app-text'}`}>
                        {a.quantite} <span className="font-normal text-[13px] text-app-muted">{a.unite}</span>
                      </p>
                      {a.quantite_min > 0 && <p className="font-data text-[12px] text-app-faint">min. {a.quantite_min}</p>}
                    </td>
                    <td className="px-3 py-3 text-app-muted hidden md:table-cell">{a.emplacement || '—'}</td>
                    <td className="px-3 py-3"><Pastille ton={ETATS[a.etat]?.ton}>{ETATS[a.etat]?.label || a.etat}</Pastille></td>
                    <td className="px-3 py-3 hidden lg:table-cell whitespace-nowrap font-data text-[13px]">
                      <p className="text-app-muted">Dernière : {fmtDate(a.date_derniere_verification)}</p>
                      <p className={verifDue ? 'font-semibold text-app-danger' : 'text-app-muted'}>
                        Prochaine : {fmtDate(a.date_prochaine_verification)}{verifDue && ' (en retard)'}
                      </p>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end">
                        {gerer && <>
                        <BoutonIcone label={`Entrée de stock : ${a.nom_article}`} icone={ArrowDownCircle} onClick={() => ouvrir('entree', a, { quantite: '', motif: '' })} />
                        <BoutonIcone label={`Sortie de stock : ${a.nom_article}`} icone={ArrowUpCircle} onClick={() => ouvrir('sortie', a, { quantite: '', motif: '', destination: '' })} />
                        <BoutonIcone label={`Enregistrer une vérification : ${a.nom_article}`} icone={ShieldCheck} onClick={() => ouvrir('verif', a, { resultat: 'conforme', observations: '', actions_correctives: '' })} />
                        </>}
                        <BoutonIcone label={`Historique : ${a.nom_article}`} icone={History} onClick={() => openHistorique(a)} />
                        {gerer && <>
                        <BoutonIcone label={`Modifier : ${a.nom_article}`} icone={Pencil} onClick={() => ouvrirEdition(a)} />
                        <BoutonIcone label={`Supprimer : ${a.nom_article}`} icone={Trash2} danger onClick={() => ouvrir('delete', a)} />
                        </>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Ajout */}
      <Modal isOpen={modal?.type === 'ajout'} onClose={fermer} title="Ajouter un article" size="lg">
        <form onSubmit={handleAdd} className="space-y-4">
          <Alerte>{modalError}</Alerte>
          <ChampsArticle valeurs={modalData} setValeurs={setModalData} avecQuantite />
          {piedFenetre('Ajouter l’article', 'Enregistrement…')}
        </form>
      </Modal>

      {/* Modification */}
      <Modal isOpen={modal?.type === 'edit'} onClose={fermer} title={`Modifier : ${nomArticle || ''}`} size="lg">
        <form onSubmit={handleEdit} className="space-y-4">
          <Alerte>{modalError}</Alerte>
          <ChampsArticle valeurs={modalData} setValeurs={setModalData} />
          <p className="text-[13px] text-app-faint">La quantité se modifie par une entrée ou une sortie de stock.</p>
          {piedFenetre('Enregistrer', 'Enregistrement…')}
        </form>
      </Modal>

      {/* Entrée / sortie */}
      <Modal isOpen={modal?.type === 'entree' || modal?.type === 'sortie'} onClose={fermer}
        title={`${modal?.type === 'entree' ? 'Entrée' : 'Sortie'} de stock : ${nomArticle || ''}`}>
        <form onSubmit={handleMouvement} className="space-y-4">
          <Alerte>{modalError}</Alerte>
          {modal?.type === 'sortie' && (
            <p className="text-[15px] text-app-muted">En stock : <span className="font-data font-semibold text-app-text">{modal.article.quantite} {modal.article.unite}</span></p>
          )}
          <Champ label="Quantité *" htmlFor="m-qte">
            <input id="m-qte" type="number" min="1" max={modal?.type === 'sortie' ? modal.article.quantite : undefined} required value={modalData.quantite || ''} onChange={setData('quantite')} className="input-neu" />
          </Champ>
          <Champ label="Motif" htmlFor="m-motif">
            <input id="m-motif" value={modalData.motif || ''} onChange={setData('motif')} placeholder={modal?.type === 'entree' ? 'Ex. : réapprovisionnement fournisseur' : 'Ex. : remise à l’équipe gros œuvre'} className="input-neu" />
          </Champ>
          {modal?.type === 'sortie' && (
            <Champ label="Destination" htmlFor="m-dest">
              <input id="m-dest" value={modalData.destination || ''} onChange={setData('destination')} placeholder="Ex. : zone nord" className="input-neu" />
            </Champ>
          )}
          {piedFenetre('Valider', 'Enregistrement…')}
        </form>
      </Modal>

      {/* Vérification */}
      <Modal isOpen={modal?.type === 'verif'} onClose={fermer} title={`Vérification : ${nomArticle || ''}`}>
        <form onSubmit={handleVerif} className="space-y-4">
          <Alerte>{modalError}</Alerte>
          <Champ label="Résultat *" htmlFor="v-res">
            <select id="v-res" required value={modalData.resultat || 'conforme'} onChange={setData('resultat')} className="select-neu">
              {Object.entries(RESULTATS).map(([v, r]) => <option key={v} value={v}>{r.label}</option>)}
            </select>
          </Champ>
          <Champ label="Observations" htmlFor="v-obs">
            <textarea id="v-obs" rows={3} value={modalData.observations || ''} onChange={setData('observations')} className="textarea-neu" />
          </Champ>
          <Champ label="Actions correctives" htmlFor="v-act">
            <textarea id="v-act" rows={2} value={modalData.actions_correctives || ''} onChange={setData('actions_correctives')} className="textarea-neu" />
          </Champ>
          {piedFenetre('Enregistrer la vérification', 'Enregistrement…')}
        </form>
      </Modal>

      {/* Historique */}
      <Modal isOpen={modal?.type === 'historique'} onClose={fermer} title={`Historique : ${nomArticle || ''}`} size="lg">
        <Alerte>{modalError}</Alerte>
        {!modalHistory ? (
          <Chargement texte="Chargement de l’historique…" />
        ) : (
          <div className="space-y-6">
            <section>
              <h4 className="text-[15px] font-semibold text-app-text mb-2">Vérifications <span className="font-data font-normal text-app-faint">{modalHistory.verifs.length}</span></h4>
              {modalHistory.verifs.length === 0 ? (
                <p className="text-[15px] text-app-muted">Aucune vérification enregistrée.</p>
              ) : (
                <ul className="rounded-lg border border-app-border divide-y divide-app-border max-h-60 overflow-y-auto">
                  {modalHistory.verifs.map((v) => (
                    <li key={v.id_verification} className="px-4 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-data text-[14px] font-medium text-app-text">{fmtDate(v.date_verification)}</span>
                        <Pastille ton={RESULTATS[v.resultat]?.ton}>{RESULTATS[v.resultat]?.label || v.resultat}</Pastille>
                      </div>
                      {v.observations && <p className="mt-1 text-[14px] text-app-muted">{v.observations}</p>}
                      {v.verificateur_nom && <p className="mt-0.5 text-[13px] text-app-faint">par {v.verificateur_nom}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section>
              <h4 className="text-[15px] font-semibold text-app-text mb-2">Mouvements <span className="font-data font-normal text-app-faint">{modalHistory.mouvements.length}</span></h4>
              {modalHistory.mouvements.length === 0 ? (
                <p className="text-[15px] text-app-muted">Aucun mouvement enregistré.</p>
              ) : (
                <ul className="rounded-lg border border-app-border divide-y divide-app-border max-h-60 overflow-y-auto">
                  {modalHistory.mouvements.map((m) => (
                    <li key={m.id_mouvement} className="flex items-start justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-[14px]">
                          <span className={`font-data font-semibold ${m.type_mouvement === 'entree' ? 'text-app-success' : 'text-app-text'}`}>
                            {m.type_mouvement === 'entree' ? '+' : '−'}{m.quantite}
                          </span>
                          <span className="ml-2 text-app-muted">{MOUVEMENT_LABELS[m.type_mouvement] || m.type_mouvement}</span>
                        </p>
                        {m.motif && <p className="text-[13px] text-app-faint">{m.motif}</p>}
                      </div>
                      <div className="text-right shrink-0 font-data text-[13px] text-app-faint">
                        <p>{fmtDate(m.date_mouvement)}</p>
                        {m.effectue_par_nom && <p>{m.effectue_par_nom}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </Modal>

      {/* Suppression */}
      <Modal isOpen={modal?.type === 'delete'} onClose={fermer} title="Supprimer l’article" size="sm">
        <div className="space-y-4">
          <Alerte>{modalError}</Alerte>
          <p className="text-[15px] text-app-muted">
            Supprimer <span className="font-semibold text-app-text">« {nomArticle} »</span> ? L’historique des vérifications et des mouvements sera aussi supprimé. Cette action est définitive.
          </p>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={fermer} className="btn btn-soft">Annuler</button>
            <button type="button" onClick={handleDelete} disabled={saving} className="btn btn-danger">{saving ? 'Suppression…' : 'Supprimer'}</button>
          </div>
        </div>
      </Modal>
    </>
  );
}
