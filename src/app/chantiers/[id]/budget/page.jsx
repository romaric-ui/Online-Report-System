'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { Wallet, Plus, Check, X, Receipt } from 'lucide-react';
import Modal from '../../../components/Modal';
import { Alerte, Champ, Chargement, EnTetePage, EtatVide, GrilleKpi, Kpi, dateSaisie, useDroits } from '../../../components/app/AppKit';
import { useChantier } from '../../../components/chantier/ChantierContext';
import { estClos } from '../../../../../lib/chantier-statut';

const CATEGORIE_LABELS = {
  materiaux: 'Matériaux',
  main_oeuvre: "Main d'œuvre",
  location: 'Location',
  sous_traitance: 'Sous-traitance',
  transport: 'Transport',
  autre: 'Autre',
};

// Statuts de dépense, aux couleurs communes de StatutBadge
const STATUTS_DEPENSE = {
  en_attente: { label: 'En attente', cls: 'bg-[var(--st-attente-bg)] text-[var(--st-attente-fg)]' },
  validee:    { label: 'Validée',    cls: 'bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)]' },
  rejetee:    { label: 'Rejetée',    cls: 'bg-[var(--st-alerte-bg)] text-[var(--st-alerte-fg)]' },
};

const DEVISES = ['XOF', 'EUR', 'USD'];

function formatMontant(montant, devise = 'XOF') {
  return `${Math.round(parseFloat(montant) || 0).toLocaleString('fr-FR')} ${devise}`;
}

const aujourdhui = () => dateSaisie(new Date());
const DEPENSE_VIDE = () => ({ libelle: '', montant: '', date_depense: aujourdhui(), categorie: 'materiaux', fournisseur: '', notes: '' });

export default function ChantierBudgetPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  // Tout membre qui voit la page saisit des dépenses ; budget et validation : admin d'entreprise
  const gererBudget = useDroits()('gererBudget');
  // Chantier terminé ou annulé : plus de nouvelle dépense (409 CHANTIER_CLOS) ; celles en attente se valident encore
  const { chantier } = useChantier();
  const clos = estClos(chantier?.statut);

  const [synthese, setSynthese] = useState(null);
  const [depenses, setDepenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [categorieFiltree, setCategorieFiltree] = useState('');

  const [showBudget, setShowBudget] = useState(false);
  const [budgetForm, setBudgetForm] = useState({ budget_total: '', devise: 'XOF' });
  const [budgetError, setBudgetError] = useState('');
  const [savingBudget, setSavingBudget] = useState(false);

  const [showDepense, setShowDepense] = useState(false);
  const [depenseForm, setDepenseForm] = useState(DEPENSE_VIDE);
  const [depenseError, setDepenseError] = useState('');
  const [savingDepense, setSavingDepense] = useState(false);
  const [validatingId, setValidatingId] = useState(null);

  const fetchSynthese = useCallback(async () => {
    try {
      const res = await fetch(`/api/chantiers/${id}/budget`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger le budget');
      setSynthese(json.data);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [id]);

  const fetchDepenses = useCallback(async () => {
    try {
      const p = new URLSearchParams({ limit: '50' });
      if (categorieFiltree) p.set('categorie', categorieFiltree);
      const res = await fetch(`/api/chantiers/${id}/depenses?${p.toString()}`);
      const json = await res.json();
      if (res.ok && json.success) setDepenses(json.data || []);
    } catch {
      // non bloquant
    }
  }, [id, categorieFiltree]);

  useEffect(() => { fetchSynthese(); }, [fetchSynthese]);
  useEffect(() => { fetchDepenses(); }, [fetchDepenses]);

  const ouvrirBudget = () => {
    setBudgetForm(synthese ? { budget_total: synthese.budget_total, devise: synthese.devise } : { budget_total: '', devise: 'XOF' });
    setBudgetError('');
    setShowBudget(true);
  };

  const handleBudgetSubmit = async (e) => {
    e.preventDefault();
    if (!budgetForm.budget_total) return;
    setSavingBudget(true);
    setBudgetError('');
    try {
      const res = await fetch(`/api/chantiers/${id}/budget`, {
        method: synthese ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(budgetForm),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur');
      setShowBudget(false);
      fetchSynthese();
    } catch (err) {
      setBudgetError(err.message || 'Erreur inattendue');
    } finally {
      setSavingBudget(false);
    }
  };

  const handleDepenseSubmit = async (e) => {
    e.preventDefault();
    setDepenseError('');
    setSavingDepense(true);
    try {
      const res = await fetch(`/api/chantiers/${id}/depenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(depenseForm),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur');
      setShowDepense(false);
      fetchDepenses();
      fetchSynthese();
    } catch (err) {
      setDepenseError(err.message || 'Erreur inattendue');
    } finally {
      setSavingDepense(false);
    }
  };

  const handleValiderDepense = async (idDepense, statut) => {
    setValidatingId(idDepense);
    setError('');
    try {
      const res = await fetch(`/api/chantiers/${id}/depenses`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_depense: idDepense, statut }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Mise à jour impossible');
      fetchDepenses();
      fetchSynthese();
    } catch (err) {
      setError(err.message);
    } finally {
      setValidatingId(null);
    }
  };

  const setD = (champ) => (e) => setDepenseForm((p) => ({ ...p, [champ]: e.target.value }));

  const pct = synthese?.pourcentage_consomme ?? 0;
  const devise = synthese?.devise ?? 'XOF';
  const depasse = synthese && synthese.reste < 0;

  if (loading) return <Chargement texte="Chargement du budget…" />;

  return (
    <>
      <EnTetePage
        titre="Budget et dépenses"
        description="Le budget du chantier et chaque dépense, validée ou en attente."
        actions={<>
          {synthese && gererBudget && <button type="button" onClick={ouvrirBudget} className="btn btn-soft">Modifier le budget</button>}
          {!clos && (
            <button type="button" onClick={() => { setDepenseForm(DEPENSE_VIDE()); setDepenseError(''); setShowDepense(true); }} className="btn btn-primary">
              <Plus className="w-4 h-4" aria-hidden="true" /> Nouvelle dépense
            </button>
          )}
        </>}
      />

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}
      {clos && (
        <div className="mb-5">
          <Alerte ton="info">Ce chantier est {chantier.statut === 'termine' ? 'terminé' : 'annulé'} : plus aucune dépense ne peut être ajoutée. Les dépenses en attente peuvent encore être validées ou rejetées.</Alerte>
        </div>
      )}

      {error && !synthese ? null : !synthese ? (
        <div className="mb-6">
          <EtatVide icone={Wallet} titre="Aucun budget défini"
            texte={gererBudget ? 'Fixez le budget du chantier pour suivre sa consommation au fil des dépenses.' : 'L’administrateur de l’entreprise n’a pas encore fixé le budget de ce chantier.'}
            action={gererBudget && <button type="button" onClick={ouvrirBudget} className="btn btn-primary">Définir le budget</button>} />
        </div>
      ) : (
        <>
          <GrilleKpi>
            <Kpi label="Budget total" valeur={formatMontant(synthese.budget_total, devise)} />
            <Kpi label="Dépensé (validé)" valeur={formatMontant(synthese.total_depense_validee, devise)} sous={`${pct} % du budget`} />
            <Kpi label="En attente de validation" valeur={formatMontant(synthese.total_depense_en_attente, devise)} />
            <Kpi label="Reste disponible" valeur={formatMontant(synthese.reste, devise)} ton={depasse ? 'alerte' : 'neutre'} />
          </GrilleKpi>

          <div className="rounded-xl bg-app-surface border border-app-border px-5 py-4 mb-6">
            <div className="flex items-baseline justify-between mb-2 text-[15px]">
              <span className="font-semibold text-app-text">Consommation du budget</span>
              <span className={`font-data font-medium ${depasse ? 'text-app-danger' : 'text-app-text'}`}>{pct} %</span>
            </div>
            <div className="h-3 w-full rounded-full bg-app-subtle border border-app-border overflow-hidden"
              role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(pct, 100)} aria-label="Consommation du budget">
              <div className={`h-full ${depasse ? 'bg-app-danger' : 'bg-app-accent'}`} style={{ width: `${Math.min(pct, 100)}%` }} />
            </div>
            {depasse && (
              <p className="mt-2 text-[15px] font-semibold text-app-danger">Dépassement de {formatMontant(Math.abs(synthese.reste), devise)}</p>
            )}
          </div>
        </>
      )}

      <section className="rounded-xl bg-app-surface border border-app-border">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-app-border">
          <h3 className="text-lg font-semibold text-app-text flex items-center gap-2">
            Dépenses <span className="font-data text-sm font-normal text-app-faint">{depenses.length}</span>
          </h3>
          <div className="flex items-center gap-3">
            <label htmlFor="b-filtre" className="text-[15px] text-app-muted">Catégorie</label>
            <select id="b-filtre" value={categorieFiltree} onChange={(e) => setCategorieFiltree(e.target.value)} className="select-neu h-10 py-2 w-48">
              <option value="">Toutes</option>
              {Object.entries(CATEGORIE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
        </div>

        {depenses.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <Receipt className="w-9 h-9 text-app-faint mx-auto mb-2" aria-hidden="true" />
            <p className="text-[15px] text-app-muted">Aucune dépense enregistrée.</p>
          </div>
        ) : (
          <ul className="divide-y divide-app-border">
            {depenses.map((d) => {
              const st = STATUTS_DEPENSE[d.statut];
              return (
                <li key={d.id_depense} className="flex flex-col sm:flex-row sm:items-center gap-3 px-5 py-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-[15px] font-semibold text-app-text">{d.libelle}</p>
                      {st && <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>{st.label}</span>}
                    </div>
                    <p className="mt-1 text-[13px] text-app-muted">
                      {CATEGORIE_LABELS[d.categorie] || d.categorie}
                      {' · '}{d.date_depense ? new Date(d.date_depense).toLocaleDateString('fr-FR') : '—'}
                      {d.fournisseur ? ` · ${d.fournisseur}` : ''}
                      {d.notes ? ` · ${d.notes}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <p className="font-data text-[17px] font-medium text-app-text whitespace-nowrap">{formatMontant(d.montant, devise)}</p>
                    {gererBudget && d.statut === 'en_attente' && (
                      <div className="flex gap-2">
                        <button type="button" disabled={validatingId === d.id_depense} onClick={() => handleValiderDepense(d.id_depense, 'validee')} className="btn btn-soft h-10 px-3 text-app-success">
                          <Check className="w-4 h-4" aria-hidden="true" /> Valider
                        </button>
                        <button type="button" disabled={validatingId === d.id_depense} onClick={() => handleValiderDepense(d.id_depense, 'rejetee')} className="btn btn-soft h-10 px-3 text-app-danger">
                          <X className="w-4 h-4" aria-hidden="true" /> Rejeter
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Modal isOpen={gererBudget && showBudget} onClose={() => setShowBudget(false)} title={synthese ? 'Modifier le budget' : 'Définir le budget'} size="sm">
        <form onSubmit={handleBudgetSubmit} className="space-y-4">
          <Alerte>{budgetError}</Alerte>
          <div className="grid grid-cols-[1fr_7rem] gap-3">
            <Champ label="Budget total *" htmlFor="b-total">
              <input id="b-total" type="number" step="0.01" min="0" value={budgetForm.budget_total} autoFocus
                onChange={(e) => setBudgetForm((p) => ({ ...p, budget_total: e.target.value }))} placeholder="Ex. : 5000000" className="input-neu" required />
            </Champ>
            <Champ label="Devise" htmlFor="b-devise">
              <select id="b-devise" value={budgetForm.devise} onChange={(e) => setBudgetForm((p) => ({ ...p, devise: e.target.value }))} className="select-neu">
                {DEVISES.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </Champ>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowBudget(false)} className="btn btn-soft">Annuler</button>
            <button type="submit" disabled={savingBudget} className="btn btn-primary">{savingBudget ? 'Enregistrement…' : 'Enregistrer'}</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={showDepense} onClose={() => setShowDepense(false)} title="Nouvelle dépense">
        <form onSubmit={handleDepenseSubmit} className="space-y-4">
          <Alerte>{depenseError}</Alerte>
          <Champ label="Libellé *" htmlFor="d-libelle">
            <input id="d-libelle" value={depenseForm.libelle} onChange={setD('libelle')} placeholder="Ex. : 50 sacs de ciment" className="input-neu" required autoFocus />
          </Champ>
          <div className="grid gap-4 sm:grid-cols-2">
            <Champ label={`Montant (${devise}) *`} htmlFor="d-montant">
              <input id="d-montant" type="number" step="0.01" min="0" value={depenseForm.montant} onChange={setD('montant')} className="input-neu" required />
            </Champ>
            <Champ label="Date *" htmlFor="d-date">
              <input id="d-date" type="date" value={depenseForm.date_depense} onChange={setD('date_depense')} className="input-neu" required />
            </Champ>
            <Champ label="Catégorie *" htmlFor="d-cat">
              <select id="d-cat" value={depenseForm.categorie} onChange={setD('categorie')} className="select-neu">
                {Object.entries(CATEGORIE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Champ>
            <Champ label="Fournisseur" htmlFor="d-fourn">
              <input id="d-fourn" value={depenseForm.fournisseur} onChange={setD('fournisseur')} className="input-neu" />
            </Champ>
          </div>
          <Champ label="Notes" htmlFor="d-notes">
            <input id="d-notes" value={depenseForm.notes} onChange={setD('notes')} className="input-neu" placeholder="Facultatif" />
          </Champ>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowDepense(false)} className="btn btn-soft">Annuler</button>
            <button type="submit" disabled={savingDepense} className="btn btn-primary">{savingDepense ? 'Ajout…' : 'Ajouter la dépense'}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
