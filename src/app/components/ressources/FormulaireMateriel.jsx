'use client';
// Formulaire d'ajout de matériel au parc, affiché dans un Modal (page Matériel et onglet Matériel d'un chantier).
// Les valeurs suivent les ENUM de la table Materiel.
import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { Alerte, Champ } from '../app/AppKit';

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

const VALEURS_VIDES = {
  nom: '', categorie: 'outil', reference: '', numero_serie: '',
  marque: '', etat: 'bon', date_achat: '', prix_achat: '',
  date_prochaine_maintenance: '', localisation: '', notes: '',
};
const CHAMPS_LIBRES = ['nom', 'reference', 'numero_serie', 'marque', 'date_achat', 'prix_achat', 'date_prochaine_maintenance', 'localisation', 'notes'];

/**
 * @param {(materiel: object) => void} onSaved reçoit { id_materiel } renvoyé par l'API
 * @param {() => void} onCancel
 * @param {(modifie: boolean) => void} [onModifie]
 */
export default function FormulaireMateriel({ onSaved, onCancel, onModifie }) {
  const [values, setValues] = useState(VALEURS_VIDES);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    onModifie?.(CHAMPS_LIBRES.some((k) => String(values[k]).trim() !== ''));
  }, [values, onModifie]);

  const set = (f) => (e) => setValues((p) => ({ ...p, [f]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!values.nom.trim()) { setError('Le nom est requis.'); return; }
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/materiel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de la création');
      onModifie?.(false);
      onSaved(json.data);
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

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2">
        <button type="button" onClick={onCancel} className="btn btn-soft">Annuler</button>
        <button type="submit" disabled={saving} className="btn btn-primary">
          <Save className="w-4 h-4" aria-hidden="true" />{saving ? 'Ajout…' : 'Ajouter le matériel'}
        </button>
      </div>
    </form>
  );
}
