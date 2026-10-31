'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Plus, MapPin } from 'lucide-react';
import Modal from '../../../../components/Modal';
import { Alerte, Chargement, EnTetePage, EtatVide, useDroits, useFenetreSaisie } from '../../../../components/app/AppKit';
import { BadgeDef, Etiquette, GRAVITE, NavHse, STATUT_INCIDENT, TYPE_INCIDENT } from '../../../../components/chantier/HseKit';
import FormulaireIncident from '../../../../components/chantier/FormulaireIncident';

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
  // Tout membre déclare ; le suivi (statut) est réservé à l'admin et au chef de chantier
  const traiter = useDroits()('gererChantier');

  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState(null);
  const fenetre = useFenetreSaisie('Abandonner la déclaration en cours ?');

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
  const boutonDeclarer = (
    <button type="button" onClick={fenetre.ouvrir} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Déclarer un incident</button>
  );

  return (
    <>
      <NavHse id={id} />
      <EnTetePage
        titre="Incidents de sécurité"
        description={`${incidents.length} incident${incidents.length > 1 ? 's' : ''} déclaré${incidents.length > 1 ? 's' : ''}, dont ${ouverts} ouvert${ouverts > 1 ? 's' : ''}`}
        actions={boutonDeclarer}
      />

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement des incidents…" />
      ) : incidents.length === 0 ? (
        <EtatVide icone={AlertTriangle} titre="Aucun incident déclaré" texte="Déclarez ici les accidents, presqu’accidents et situations dangereuses pour en garder la trace et suivre les actions."
          action={boutonDeclarer} />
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
                    {traiter && <>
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
                    </>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal isOpen={fenetre.ouvert} onClose={fenetre.fermer} title="Déclarer un incident" size="lg">
        <FormulaireIncident id={id} onModifie={fenetre.onModifie} onCancel={fenetre.fermer}
          onSaved={() => { fenetre.terminer(); fetchIncidents(); }} />
      </Modal>
    </>
  );
}
