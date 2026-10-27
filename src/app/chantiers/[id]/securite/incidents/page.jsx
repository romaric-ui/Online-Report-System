'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Plus, MapPin } from 'lucide-react';
import Modal from '../../../../components/Modal';
import { Alerte, Champ, Chargement, EnTetePage, EtatVide } from '../../../../components/app/AppKit';
import { BadgeDef, Etiquette, GRAVITE, NavHse, STATUT_INCIDENT, TYPE_INCIDENT } from '../../../../components/chantier/HseKit';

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

const DETAILS = [
  ['victimes', 'Victimes'],
  ['temoins', 'Témoins'],
  ['causes', 'Causes identifiées'],
  ['mesures_immediates', 'Mesures immédiates'],
  ['actions_correctives', 'Actions correctives'],
];

const fmtDateHeure = (d) => new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function IncidentsPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);

  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);

  const fetchIncidents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/chantiers/${id}/securite/incidents?limit=100`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger les incidents');
      setIncidents(json.data || []);
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchIncidents(); }, [fetchIncidents]);

  const handleChange = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const ouvrir = () => {
    setForm(EMPTY_FORM);
    setFormError('');
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!form.description.trim()) { setFormError('La description est requise.'); return; }
    if (!form.date_incident) { setFormError('La date est requise.'); return; }
    setSaving(true);
    try {
      const res = await fetch(`/api/chantiers/${id}/securite/incidents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de la déclaration');
      setShowForm(false);
      fetchIncidents();
    } catch (err) {
      setFormError(err.message || 'Erreur inattendue');
    } finally {
      setSaving(false);
    }
  };

  const handleStatutChange = async (incidentId, newStatut) => {
    setUpdatingId(incidentId);
    setError('');
    try {
      const res = await fetch(`/api/chantiers/${id}/securite/incidents/${incidentId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statut: newStatut }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur');
      fetchIncidents();
    } catch (err) {
      setError(err.message || 'Erreur de mise à jour');
    } finally {
      setUpdatingId(null);
    }
  };

  const ouverts = incidents.filter((i) => i.statut !== 'clos').length;

  return (
    <>
      <NavHse id={id} />
      <EnTetePage
        titre="Incidents de sécurité"
        description={`${incidents.length} incident${incidents.length > 1 ? 's' : ''} déclaré${incidents.length > 1 ? 's' : ''}, dont ${ouverts} ouvert${ouverts > 1 ? 's' : ''}`}
        actions={<button type="button" onClick={ouvrir} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Déclarer un incident</button>}
      />

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement des incidents…" />
      ) : incidents.length === 0 ? (
        <EtatVide icone={AlertTriangle} titre="Aucun incident déclaré" texte="Déclarez ici les accidents, presqu’accidents et situations dangereuses pour en garder la trace et suivre les actions."
          action={<button type="button" onClick={ouvrir} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Déclarer un incident</button>} />
      ) : (
        <ul className="rounded-xl border border-app-border bg-app-surface divide-y divide-app-border">
          {incidents.map((inc) => {
            const details = DETAILS.filter(([k]) => inc[k]);
            return (
              <li key={inc.id_incident} className="px-5 py-4">
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <BadgeDef def={GRAVITE} valeur={inc.gravite} />
                      <Etiquette>{TYPE_INCIDENT[inc.type_incident] || inc.type_incident || 'Type non précisé'}</Etiquette>
                      <span className="font-data text-[13px] text-app-muted">{fmtDateHeure(inc.date_incident)}</span>
                    </div>
                    <p className="text-[15px] font-medium text-app-text">{inc.description}</p>
                    <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-app-muted">
                      {inc.lieu && <span className="inline-flex items-center gap-1"><MapPin className="w-4 h-4 text-app-faint" aria-hidden="true" />{inc.lieu}</span>}
                      {inc.jours_arret > 0 && <span className="font-semibold text-app-danger">{inc.jours_arret} jour{inc.jours_arret > 1 ? 's' : ''} d’arrêt</span>}
                    </p>
                    {details.length > 0 && (
                      <details className="mt-2 group">
                        <summary className="cursor-pointer text-[14px] font-semibold text-app-accent-text hover:underline w-fit">Voir le détail</summary>
                        <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2 rounded-lg border border-app-border bg-app-subtle p-4">
                          {details.map(([k, label]) => (
                            <div key={k}>
                              <dt className="font-data text-[12px] uppercase tracking-[0.06em] text-app-muted">{label}</dt>
                              <dd className="text-[15px] text-app-text whitespace-pre-line">{inc[k]}</dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <BadgeDef def={STATUT_INCIDENT} valeur={inc.statut} />
                    <label htmlFor={`st-${inc.id_incident}`} className="sr-only">Changer le statut</label>
                    <select
                      id={`st-${inc.id_incident}`}
                      value={inc.statut}
                      disabled={updatingId === inc.id_incident}
                      onChange={(e) => handleStatutChange(inc.id_incident, e.target.value)}
                      className="select-neu h-10 py-1.5 w-auto"
                    >
                      {Object.entries(STATUT_INCIDENT).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
                    </select>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal isOpen={showForm} onClose={() => setShowForm(false)} title="Déclarer un incident" size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Alerte>{formError}</Alerte>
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
            <button type="button" onClick={() => setShowForm(false)} className="btn btn-soft">Annuler</button>
            <button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'Enregistrement…' : 'Déclarer l’incident'}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
