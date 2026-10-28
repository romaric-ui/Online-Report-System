'use client';
// Formulaire d'un ouvrier, affiché dans un Modal (page Ouvriers et onglet Équipe d'un chantier).
// Sans `ouvrier` : création. Avec `ouvrier` : modification (statut en plus) et suppression.
import { useEffect, useMemo, useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import { Alerte, Champ, dateSaisie } from '../app/AppKit';

export const POSTES = [
  'Maçon', 'Électricien', 'Plombier', 'Peintre', 'Carreleur',
  'Charpentier', 'Ferronnier', 'Manœuvre', "Chef d'équipe",
  "Conducteur d'engins", 'Autre',
];

// Valeurs de l'ENUM Ouvrier.statut
export const STATUT_OUVRIER = {
  actif:    { label: 'Actif',    ton: 'ok' },
  en_conge: { label: 'En congé', ton: 'attente' },
  inactif:  { label: 'Inactif',  ton: 'neutre' },
};

function valeursDepuis(o) {
  return {
    nom:           o?.nom || '',
    prenom:        o?.prenom || '',
    telephone:     o?.telephone || '',
    poste:         o?.poste || '',
    specialite:    o?.specialite || '',
    taux_horaire:  o?.taux_horaire ?? '',
    date_embauche: dateSaisie(o?.date_embauche),
    ...(o ? { statut: o.statut || 'actif' } : {}),
  };
}

/**
 * @param {object} [ouvrier] ouvrier à modifier ; absent pour une création
 * @param {(ouvrier: object) => void} onSaved reçoit { id_ouvrier } en création
 * @param {() => void} onCancel
 * @param {(modifie: boolean) => void} [onModifie]
 * @param {() => void} [onSupprime] appelé après la suppression
 */
export default function FormulaireOuvrier({ ouvrier, onSaved, onCancel, onModifie, onSupprime }) {
  const initiales = useMemo(() => valeursDepuis(ouvrier), [ouvrier]);
  const [values, setValues] = useState(initiales);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const edition = !!ouvrier;

  useEffect(() => {
    onModifie?.(Object.keys(values).some((k) => String(values[k]).trim() !== String(initiales[k]).trim()));
  }, [values, initiales, onModifie]);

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
      const res = await fetch(edition ? `/api/ouvriers/${ouvrier.id_ouvrier}` : '/api/ouvriers', {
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
    if (!window.confirm(`Supprimer ${ouvrier.prenom} ${ouvrier.nom} ? Cette action est définitive.`)) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/ouvriers/${ouvrier.id_ouvrier}`, { method: 'DELETE' });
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
            {values.poste && !POSTES.includes(values.poste) && <option value={values.poste}>{values.poste}</option>}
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
        {edition && (
          <Champ label="Statut" htmlFor="ou-statut">
            <select id="ou-statut" value={values.statut} onChange={set('statut')} className="select-neu">
              {Object.entries(STATUT_OUVRIER).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
            </select>
          </Champ>
        )}
      </div>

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
            {saving ? 'Enregistrement…' : edition ? 'Enregistrer' : 'Ajouter l’ouvrier'}
          </button>
        </div>
      </div>
    </form>
  );
}
