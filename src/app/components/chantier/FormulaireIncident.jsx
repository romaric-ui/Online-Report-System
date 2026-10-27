'use client';
// Formulaire de déclaration d'incident, affiché dans un Modal (vue d'ensemble Sécurité et page Incidents).
import { useEffect, useState } from 'react';
import { Alerte, Champ } from '../app/AppKit';
import { GRAVITE, TYPE_INCIDENT } from './HseKit';

const EMPTY_FORM = {
  type_incident: 'accident',
  gravite: 'mineur',
  date_incident: '',
  lieu: '',
  description: '',
  victimes: '',
  temoins: '',
  causes: '',
  mesures_immediates: '',
  actions_correctives: '',
  jours_arret: 0,
};

/**
 * @param {string} id          identifiant du chantier
 * @param {() => void} onSaved appelé après la déclaration
 * @param {() => void} onCancel
 * @param {(modifie: boolean) => void} [onModifie] signale une saisie en cours (pour confirmer avant de fermer)
 */
export default function FormulaireIncident({ id, onSaved, onCancel, onModifie }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    onModifie?.(Boolean(form.description.trim() || form.lieu.trim() || form.causes.trim()));
  }, [form, onModifie]);

  const handleChange = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.description.trim()) { setError('La description est requise.'); return; }
    if (!form.date_incident) { setError('La date est requise.'); return; }
    setSaving(true);
    try {
      const res = await fetch(`/api/chantiers/${id}/securite/incidents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de la déclaration');
      onModifie?.(false);
      onSaved();
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Alerte>{error}</Alerte>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ label="Type d’incident *" htmlFor="i-type">
          <select id="i-type" value={form.type_incident} onChange={handleChange('type_incident')} className="select-neu">
            {Object.entries(TYPE_INCIDENT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Champ>
        <Champ label="Gravité *" htmlFor="i-gravite">
          <select id="i-gravite" value={form.gravite} onChange={handleChange('gravite')} className="select-neu">
            {Object.entries(GRAVITE).map(([v, g]) => <option key={v} value={v}>{g.label}</option>)}
          </select>
        </Champ>
        <Champ label="Date et heure *" htmlFor="i-date">
          <input id="i-date" type="datetime-local" value={form.date_incident} onChange={handleChange('date_incident')} required className="input-neu" />
        </Champ>
        <Champ label="Lieu" htmlFor="i-lieu">
          <input id="i-lieu" value={form.lieu} onChange={handleChange('lieu')} className="input-neu" placeholder="Zone, bâtiment, niveau" />
        </Champ>
      </div>
      <Champ label="Description *" htmlFor="i-desc">
        <textarea id="i-desc" rows={3} value={form.description} onChange={handleChange('description')} required className="textarea-neu" placeholder="Circonstances de l’incident" />
      </Champ>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ label="Victimes" htmlFor="i-victimes">
          <input id="i-victimes" value={form.victimes} onChange={handleChange('victimes')} className="input-neu" placeholder="Noms, blessures" />
        </Champ>
        <Champ label="Témoins" htmlFor="i-temoins">
          <input id="i-temoins" value={form.temoins} onChange={handleChange('temoins')} className="input-neu" placeholder="Noms des témoins" />
        </Champ>
      </div>
      <Champ label="Causes identifiées" htmlFor="i-causes">
        <textarea id="i-causes" rows={2} value={form.causes} onChange={handleChange('causes')} className="textarea-neu" placeholder="Causes directes et indirectes" />
      </Champ>
      <Champ label="Mesures immédiates prises" htmlFor="i-mesures">
        <textarea id="i-mesures" rows={2} value={form.mesures_immediates} onChange={handleChange('mesures_immediates')} className="textarea-neu" placeholder="Premiers secours, mise en sécurité" />
      </Champ>
      <Champ label="Actions correctives" htmlFor="i-actions">
        <textarea id="i-actions" rows={2} value={form.actions_correctives} onChange={handleChange('actions_correctives')} className="textarea-neu" placeholder="Actions pour éviter la récidive" />
      </Champ>
      <Champ label="Jours d’arrêt" htmlFor="i-arret" className="sm:w-40">
        <input id="i-arret" type="number" min="0" value={form.jours_arret} onChange={handleChange('jours_arret')} className="input-neu" />
      </Champ>
      <div className="flex justify-end gap-3 pt-2">
        <button type="button" onClick={onCancel} className="btn btn-soft">Annuler</button>
        <button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'Enregistrement…' : 'Déclarer l’incident'}</button>
      </div>
    </form>
  );
}
