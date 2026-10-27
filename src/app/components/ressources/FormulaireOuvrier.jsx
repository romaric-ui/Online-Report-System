'use client';
// Formulaire d'ajout d'un ouvrier, affiché dans un Modal (page Équipes et onglet Équipe d'un chantier).
import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { Alerte, Champ } from '../app/AppKit';

export const POSTES = [
  'Maçon', 'Électricien', 'Plombier', 'Peintre', 'Carreleur',
  'Charpentier', 'Ferronnier', 'Manœuvre', "Chef d'équipe",
  "Conducteur d'engins", 'Autre',
];

const VALEURS_VIDES = {
  nom: '', prenom: '', telephone: '', poste: '',
  specialite: '', taux_horaire: '', date_embauche: '',
};

/**
 * @param {(ouvrier: object) => void} onSaved reçoit { id_ouvrier } renvoyé par l'API
 * @param {() => void} onCancel
 * @param {(modifie: boolean) => void} [onModifie]
 */
export default function FormulaireOuvrier({ onSaved, onCancel, onModifie }) {
  const [values, setValues] = useState(VALEURS_VIDES);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    onModifie?.(Object.values(values).some((v) => String(v).trim() !== ''));
  }, [values, onModifie]);

  const set = (f) => (e) => setValues((p) => ({ ...p, [f]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!values.nom.trim() || !values.prenom.trim()) {
      setError('Le nom et le prénom sont requis.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/ouvriers', {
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
        <Champ label="Nom *" htmlFor="ou-nom">
          <input id="ou-nom" value={values.nom} onChange={set('nom')} className="input-neu" required />
        </Champ>
        <Champ label="Prénom *" htmlFor="ou-prenom">
          <input id="ou-prenom" value={values.prenom} onChange={set('prenom')} className="input-neu" required />
        </Champ>
        <Champ label="Téléphone" htmlFor="ou-tel">
          <input id="ou-tel" type="tel" value={values.telephone} onChange={set('telephone')} className="input-neu" />
        </Champ>
        <Champ label="Poste" htmlFor="ou-poste">
          <select id="ou-poste" value={values.poste} onChange={set('poste')} className="select-neu">
            <option value="">Sélectionner</option>
            {POSTES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </Champ>
      </div>

      <Champ label="Spécialité" htmlFor="ou-specialite">
        <input id="ou-specialite" value={values.specialite} onChange={set('specialite')} placeholder="Par exemple : électricité industrielle" className="input-neu" />
      </Champ>

      <div className="grid gap-4 sm:grid-cols-2">
        <Champ label="Taux horaire (€)" htmlFor="ou-taux">
          <input id="ou-taux" type="number" step="0.01" min="0" inputMode="decimal" value={values.taux_horaire} onChange={set('taux_horaire')} className="input-neu" />
        </Champ>
        <Champ label="Date d’embauche" htmlFor="ou-embauche">
          <input id="ou-embauche" type="date" value={values.date_embauche} onChange={set('date_embauche')} className="input-neu" />
        </Champ>
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2">
        <button type="button" onClick={onCancel} className="btn btn-soft">Annuler</button>
        <button type="submit" disabled={saving} className="btn btn-primary">
          <Save className="w-4 h-4" aria-hidden="true" />{saving ? 'Ajout…' : 'Ajouter l’ouvrier'}
        </button>
      </div>
    </form>
  );
}
