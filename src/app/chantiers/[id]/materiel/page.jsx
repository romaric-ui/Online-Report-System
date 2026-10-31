'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { PackagePlus, PackageMinus, Wrench } from 'lucide-react';
import Modal from '../../../components/Modal';
import { Alerte, Champ, Chargement, EnTetePage, EtatVide, dateSaisie, useDroits } from '../../../components/app/AppKit';
import FormulaireMateriel, { CATEGORIE_LABELS, ETAT_LABELS } from '../../../components/ressources/FormulaireMateriel';

const aujourdhui = () => dateSaisie(new Date());
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '—');
const FORM_VIDE = () => ({ id_materiel: '', date_sortie: aujourdhui(), date_retour_prevue: '', etat_sortie: 'bon' });

export default function ChantierMaterielPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  // Créer dans le parc de l'entreprise est réservé à l'admin ; affecter, à l'admin et au chef de chantier
  const peut = useDroits();
  const creer = peut('gererEntreprise');
  const affecter = peut('gererChantier');

  const [affectations, setAffectations] = useState([]);
  const [disponible, setDisponible] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showModal, setShowModal] = useState(false);
  // Dans le modal : ajout au parc d'un équipement absent de la liste, puis retour à l'affectation
  const [creation, setCreation] = useState(false);
  const [form, setForm] = useState(FORM_VIDE);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [retourItem, setRetourItem] = useState(null);
  const [retour, setRetour] = useState({ date_retour: aujourdhui(), etat_retour: 'bon' });

  const fetchAffectations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/chantiers/${id}/materiel`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger le matériel');
      setAffectations(json.data || []);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [id]);

  const fetchDisponible = useCallback(async () => {
    try {
      const res = await fetch('/api/materiel?limit=200');
      const json = await res.json();
      if (res.ok && json.success) setDisponible(json.data || []);
    } catch {
      // non bloquant : la liste de choix reste vide
    }
  }, []);

  useEffect(() => { fetchAffectations(); fetchDisponible(); }, [fetchAffectations, fetchDisponible]);

  const materielCree = async ({ id_materiel }) => {
    await fetchDisponible();
    setForm((prev) => ({ ...prev, id_materiel: String(id_materiel) }));
    setCreation(false);
  };

  const handleFormChange = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const envoyer = async (method, body, setErr) => {
    setSaving(true);
    setErr('');
    try {
      const res = await fetch(`/api/chantiers/${id}/materiel`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de l’enregistrement');
      fetchAffectations();
      fetchDisponible();
      return true;
    } catch (err) {
      setErr(err.message || 'Erreur inattendue');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAffecter = async (e) => {
    e.preventDefault();
    if (!form.id_materiel) { setFormError('Sélectionnez un équipement.'); return; }
    if (await envoyer('POST', form, setFormError)) setShowModal(false);
  };

  const [retourError, setRetourError] = useState('');
  const handleRetour = async (e) => {
    e.preventDefault();
    if (await envoyer('PUT', { id_affectation: retourItem.id_affectation, ...retour }, setRetourError)) setRetourItem(null);
  };

  const affectesIds = new Set(affectations.map((a) => a.id_materiel));
  const materielDisponible = disponible.filter((m) => !affectesIds.has(m.id_materiel) && m.etat !== 'hors_service');
  const aujourdhuiStr = aujourdhui();

  return (
    <>
      <EnTetePage
        titre="Matériel sur site"
        description={`${affectations.length} équipement${affectations.length > 1 ? 's' : ''} affecté${affectations.length > 1 ? 's' : ''}`}
        actions={affecter && <button type="button" onClick={() => { setForm(FORM_VIDE()); setFormError(''); setCreation(false); setShowModal(true); }} className="btn btn-primary"><PackagePlus className="w-4 h-4" aria-hidden="true" /> Affecter du matériel</button>}
      />

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement du matériel…" />
      ) : affectations.length === 0 ? (
        <EtatVide icone={Wrench} titre="Aucun matériel sur ce chantier" texte="Affectez des équipements du parc pour savoir où ils se trouvent et quand ils reviennent." />
      ) : (
        <ul className="rounded-xl border border-app-border bg-app-surface divide-y divide-app-border">
          {affectations.map((item) => {
            const retard = item.date_retour_prevue && dateSaisie(item.date_retour_prevue) < aujourdhuiStr;
            return (
              <li key={item.id_affectation} className="flex items-center justify-between gap-4 px-5 py-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div aria-hidden="true" className="w-11 h-11 rounded-lg bg-app-subtle border border-app-border flex items-center justify-center text-app-faint shrink-0">
                    <Wrench className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[17px] font-semibold text-app-text truncate">{item.nom}</p>
                    <p className="text-[15px] text-app-muted">
                      {CATEGORIE_LABELS[item.categorie] || item.categorie} · sorti le {fmtDate(item.date_sortie)}
                      {item.date_retour_prevue && (
                        <span className={retard ? 'text-app-danger font-semibold' : ''}>
                          {' · '}retour {retard ? 'attendu depuis le' : 'prévu le'} {fmtDate(item.date_retour_prevue)}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                {affecter && (
                  <button type="button" onClick={() => { setRetour({ date_retour: aujourdhui(), etat_retour: 'bon' }); setRetourError(''); setRetourItem(item); }} className="btn btn-soft shrink-0">
                    <PackageMinus className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Retourner</span>
                    <span className="sr-only sm:hidden">Retourner {item.nom}</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={creation ? 'Ajouter au parc' : 'Affecter du matériel'}>
        {creer && creation ? (
          <FormulaireMateriel onSaved={materielCree} onCancel={() => setCreation(false)} />
        ) : (
        <form onSubmit={handleAffecter} className="space-y-4">
          <Alerte>{formError}</Alerte>
          <Champ label="Équipement *" htmlFor="m-materiel">
            <select id="m-materiel" value={form.id_materiel} onChange={handleFormChange('id_materiel')} className="select-neu" required>
              <option value="">Sélectionner un équipement</option>
              {materielDisponible.map((m) => (
                <option key={m.id_materiel} value={m.id_materiel}>
                  {m.nom}{m.marque ? ` · ${m.marque}` : ''}{m.reference ? ` (${m.reference})` : ''}
                </option>
              ))}
            </select>
          </Champ>
          {(creer || materielDisponible.length === 0) && (
            <p className="text-[15px] text-app-muted">
              {materielDisponible.length === 0 ? 'Aucun équipement disponible.' : 'L’équipement n’est pas dans la liste ?'}{' '}
              {creer
                ? <button type="button" onClick={() => setCreation(true)} className="font-semibold text-app-accent-text hover:underline">Ajouter au parc</button>
                : 'Demandez à l’administrateur de l’entreprise de l’ajouter.'}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Champ label="Date de sortie *" htmlFor="m-sortie">
              <input id="m-sortie" type="date" value={form.date_sortie} onChange={handleFormChange('date_sortie')} className="input-neu" required />
            </Champ>
            <Champ label="Retour prévu" htmlFor="m-retour">
              <input id="m-retour" type="date" value={form.date_retour_prevue} min={form.date_sortie} onChange={handleFormChange('date_retour_prevue')} className="input-neu" />
            </Champ>
          </div>
          <Champ label="État à la sortie" htmlFor="m-etat">
            <select id="m-etat" value={form.etat_sortie} onChange={handleFormChange('etat_sortie')} className="select-neu">
              {Object.entries(ETAT_LABELS).filter(([k]) => k !== 'hors_service').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Champ>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn btn-soft">Annuler</button>
            <button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'Affectation…' : 'Affecter'}</button>
          </div>
        </form>
        )}
      </Modal>

      <Modal isOpen={!!retourItem} onClose={() => setRetourItem(null)} title={retourItem ? `Retour : ${retourItem.nom}` : ''}>
        <form onSubmit={handleRetour} className="space-y-4">
          <Alerte>{retourError}</Alerte>
          <Champ label="Date de retour" htmlFor="r-date">
            <input id="r-date" type="date" value={retour.date_retour} onChange={(e) => setRetour((p) => ({ ...p, date_retour: e.target.value }))} className="input-neu" required />
          </Champ>
          <Champ label="État au retour" htmlFor="r-etat">
            <select id="r-etat" value={retour.etat_retour} onChange={(e) => setRetour((p) => ({ ...p, etat_retour: e.target.value }))} className="select-neu">
              {Object.entries(ETAT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Champ>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setRetourItem(null)} className="btn btn-soft">Annuler</button>
            <button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'Enregistrement…' : 'Confirmer le retour'}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
