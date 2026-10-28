'use client';
// Formulaire du matériel du parc, affiché dans un Modal (page Matériel et onglet Matériel d'un chantier).
// Sans `materiel` : ajout. Avec `materiel` : modification et suppression.
// Les valeurs suivent les ENUM de la table Materiel.
import { useEffect, useMemo, useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import { Alerte, Champ, dateSaisie } from '../app/AppKit';

export const CATEGORIE_LABELS = {
  outil:       'Outil',
  engin:       'Engin',
  echafaudage: 'Échafaudage',
  protection:  'Protection',
  mesure:      'Mesure',
  autre:       'Autre',
};

export const ETAT_LABELS = {
  neuf:         'Neuf',
  bon:          'Bon état',
  usage:        'Usagé',
  a_reparer:    'À réparer',
  hors_service: 'Hors service',
};

/** Ton de la pastille d'état (page Matériel). */
export const ETAT_TON = {
  neuf:         'ok',
  bon:          'ok',
  usage:        'neutre',
  a_reparer:    'attente',
  hors_service: 'alerte',
};

function valeursDepuis(m) {
  return {
    nom:          m?.nom || '',
    categorie:    m?.categorie || 'outil',
    reference:    m?.reference || '',
    numero_serie: m?.numero_serie || '',
    marque:       m?.marque || '',
    etat:         m?.etat || 'bon',
    date_achat:   dateSaisie(m?.date_achat),
    prix_achat:   m?.prix_achat ?? '',
    date_prochaine_maintenance: dateSaisie(m?.date_prochaine_maintenance),
    localisation: m?.localisation || '',
    notes:        m?.notes || '',
  };
}

/**
 * @param {object} [materiel] matériel à modifier ; absent pour un ajout
 * @param {(materiel: object) => void} onSaved reçoit { id_materiel } en ajout
 * @param {() => void} onCancel
 * @param {(modifie: boolean) => void} [onModifie]
 * @param {() => void} [onSupprime] appelé après la suppression
 */
export default function FormulaireMateriel({ materiel, onSaved, onCancel, onModifie, onSupprime }) {
  const initiales = useMemo(() => valeursDepuis(materiel), [materiel]);
  const [values, setValues] = useState(initiales);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const edition = !!materiel;

  useEffect(() => {
    onModifie?.(Object.keys(values).some((k) => String(values[k]).trim() !== String(initiales[k]).trim()));
  }, [values, initiales, onModifie]);

  const set = (f) => (e) => setValues((p) => ({ ...p, [f]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!values.nom.trim()) { setError('Le nom est requis.'); return; }
    setSaving(true);
    setError('');
    try {
      const res = await fetch(edition ? `/api/materiel/${materiel.id_materiel}` : '/api/materiel', {
        method: edition ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de l’enregistrement');
      onModifie?.(false);
      onSaved(json.data);
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Supprimer « ${materiel.nom} » du parc ? Cette action est définitive.`)) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/materiel/${materiel.id_materiel}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de la suppression');
      onModifie?.(false);
      onSupprime?.();
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Alerte>{error}</Alerte>

      <div className="grid gap-4 sm:grid-cols-2">
        <Champ label="Nom *" htmlFor="ma-nom">
          <input id="ma-nom" value={values.nom} onChange={set('nom')} className="input-neu" required />
        </Champ>
        <Champ label="Catégorie" htmlFor="ma-categorie">
          <select id="ma-categorie" value={values.categorie} onChange={set('categorie')} className="select-neu">
            {Object.entries(CATEGORIE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Champ>
        <Champ label="Marque" htmlFor="ma-marque">
          <input id="ma-marque" value={values.marque} onChange={set('marque')} className="input-neu" />
        </Champ>
        <Champ label="Référence" htmlFor="ma-ref">
          <input id="ma-ref" value={values.reference} onChange={set('reference')} className="input-neu" />
        </Champ>
        <Champ label="Numéro de série" htmlFor="ma-serie">
          <input id="ma-serie" value={values.numero_serie} onChange={set('numero_serie')} className="input-neu" />
        </Champ>
        <Champ label="État" htmlFor="ma-etat">
          <select id="ma-etat" value={values.etat} onChange={set('etat')} className="select-neu">
            {Object.entries(ETAT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Champ>
        <Champ label="Date d’achat" htmlFor="ma-achat">
          <input id="ma-achat" type="date" value={values.date_achat} onChange={set('date_achat')} className="input-neu" />
        </Champ>
        <Champ label="Prix d’achat (€)" htmlFor="ma-prix">
          <input id="ma-prix" type="number" step="0.01" min="0" inputMode="decimal" value={values.prix_achat} onChange={set('prix_achat')} className="input-neu" />
        </Champ>
        <Champ label="Prochaine maintenance" htmlFor="ma-maintenance">
          <input id="ma-maintenance" type="date" value={values.date_prochaine_maintenance} onChange={set('date_prochaine_maintenance')} className="input-neu" />
        </Champ>
        <Champ label="Localisation" htmlFor="ma-lieu">
          <input id="ma-lieu" value={values.localisation} onChange={set('localisation')} placeholder="Dépôt, atelier…" className="input-neu" />
        </Champ>
      </div>

      <Champ label="Notes" htmlFor="ma-notes">
        <textarea id="ma-notes" value={values.notes} onChange={set('notes')} rows={2} className="textarea-neu" />
      </Champ>

      <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-3 pt-2">
        {edition && (
          <button type="button" onClick={handleDelete} disabled={saving} className="btn btn-danger sm:mr-auto">
            <Trash2 className="w-4 h-4" aria-hidden="true" /> Supprimer
          </button>
        )}
        <div className="flex flex-col-reverse sm:flex-row gap-3 sm:ml-auto">
          <button type="button" onClick={onCancel} className="btn btn-soft">Annuler</button>
          <button type="submit" disabled={saving} className="btn btn-primary">
            <Save className="w-4 h-4" aria-hidden="true" />
            {saving ? 'Enregistrement…' : edition ? 'Enregistrer' : 'Ajouter le matériel'}
          </button>
        </div>
      </div>
    </form>
  );
}
