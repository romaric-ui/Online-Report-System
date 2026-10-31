'use client';

import { use, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ShieldCheck, AlertTriangle, ClipboardList, Calendar, Plus, ChevronRight } from 'lucide-react';
import Modal from '../../../components/Modal';
import { Alerte, Chargement, EnTetePage, GrilleKpi, Kpi, Panneau, useDroits, useFenetreSaisie } from '../../../components/app/AppKit';
import {
  BadgeDef, Etiquette, GRAVITE, NavHse, Pastille, STATUT_CHECKLIST, STATUT_INCIDENT,
  TYPE_CHECKLIST, TYPE_INCIDENT, tonScore,
} from '../../../components/chantier/HseKit';
import FormulaireChecklist from '../../../components/chantier/FormulaireChecklist';
import FormulaireIncident from '../../../components/chantier/FormulaireIncident';

const ALERTES_VIDES = { ruptures: 0, verificationsDs: 0, perimes: 0 };
const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

export default function SecuriteDashboardPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  // Tout membre déclare un incident ; les checklists sont réservées à l'admin et au chef de chantier
  const gerer = useDroits()('gererChantier');

  const [checklists, setChecklists]     = useState([]);
  const [incidents, setIncidents]       = useState([]);
  const [stockAlertes, setStockAlertes] = useState(ALERTES_VIDES);
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState('');
  const fenetreChecklist = useFenetreSaisie('Abandonner la checklist en cours ?');
  const fenetreIncident  = useFenetreSaisie('Abandonner la déclaration en cours ?');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [resC, resI, resS] = await Promise.all([
        fetch(`/api/chantiers/${id}/securite/checklists?limit=100`),
        fetch(`/api/chantiers/${id}/securite/incidents?limit=100`),
        fetch(`/api/chantiers/${id}/securite/stock`),
      ]);
      const [jC, jI, jS] = await Promise.all([resC.json(), resI.json(), resS.json()]);
      if (!resC.ok || !jC.success) throw new Error(jC.error?.message || 'Impossible de charger les checklists');
      if (!resI.ok || !jI.success) throw new Error(jI.error?.message || 'Impossible de charger les incidents');
      setChecklists(jC.data || []);
      setIncidents(jI.data || []);
      if (jS.success) setStockAlertes(jS.data?.alertes || ALERTES_VIDES);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { loadData(); }, [loadData]);

  const stats = useMemo(() => {
    const withScore = checklists.filter((c) => c.score !== null && c.score !== undefined);
    const avgScore = withScore.length > 0
      ? withScore.reduce((s, c) => s + parseFloat(c.score), 0) / withScore.length
      : null;

    const incidentsOuverts = incidents.filter((i) => ['declare', 'en_enquete'].includes(i.statut)).length;

    const last = [...incidents].sort((a, b) => new Date(b.date_incident) - new Date(a.date_incident))[0];
    const joursSansAccident = last ? Math.floor((Date.now() - new Date(last.date_incident)) / 86400000) : null;

    const now = new Date();
    const checklistsMois = checklists.filter((c) => {
      const d = new Date(c.date_checklist);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    }).length;

    return { avgScore, incidentsOuverts, joursSansAccident, checklistsMois };
  }, [checklists, incidents]);

  const lienSuite = (href, label) => (
    <Link href={href} className="inline-flex items-center gap-1 text-[14px] font-semibold text-app-accent-text hover:underline">
      {label} <ChevronRight className="w-4 h-4" aria-hidden="true" />
    </Link>
  );

  return (
    <>
      <NavHse id={id} />
      <EnTetePage
        titre="Sécurité HSE"
        description="Conformité des contrôles, suivi des incidents et matériel de sécurité."
        actions={
          <>
            <button type="button" onClick={fenetreIncident.ouvrir} className="btn btn-soft"><AlertTriangle className="w-4 h-4" aria-hidden="true" /> Déclarer un incident</button>
            {gerer && <button type="button" onClick={fenetreChecklist.ouvrir} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Nouvelle checklist</button>}
          </>
        }
      />

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement de la sécurité…" />
      ) : error ? null : (
        <>
          <GrilleKpi>
            <Kpi label="Score moyen" valeur={stats.avgScore !== null ? `${stats.avgScore.toFixed(1).replace('.', ',')} %` : '—'}
              ton={tonScore(stats.avgScore) === 'attente' ? 'neutre' : tonScore(stats.avgScore)} icone={ShieldCheck} />
            <Kpi label="Incidents ouverts" valeur={stats.incidentsOuverts} ton={stats.incidentsOuverts > 0 ? 'alerte' : 'neutre'} icone={AlertTriangle} />
            <Kpi label="Jours depuis le dernier incident" valeur={stats.joursSansAccident ?? '—'} icone={Calendar} />
            <Kpi label="Checklists ce mois" valeur={stats.checklistsMois} icone={ClipboardList} />
          </GrilleKpi>

          <Panneau titre="Stock sécurité" action={lienSuite(`/chantiers/${id}/securite/stock`, 'Gérer le stock')} className="mb-6">
            <GrilleKpi colonnes="grid-cols-3" className="">
              <Kpi label="En rupture" valeur={stockAlertes.ruptures} ton={stockAlertes.ruptures > 0 ? 'alerte' : 'neutre'} />
              <Kpi label="Vérifications dues" valeur={stockAlertes.verificationsDs} ton={stockAlertes.verificationsDs > 0 ? 'alerte' : 'neutre'} />
              <Kpi label="Périmés" valeur={stockAlertes.perimes} ton={stockAlertes.perimes > 0 ? 'alerte' : 'neutre'} />
            </GrilleKpi>
          </Panneau>

          <div className="grid gap-6 xl:grid-cols-2">
            <Panneau titre="Checklists récentes" compteur={checklists.length} action={lienSuite(`/chantiers/${id}/securite/checklist`, 'Toutes les checklists')} corps={false}>
              {checklists.length === 0 ? (
                <p className="px-5 py-8 text-center text-[15px] text-app-muted">Aucune checklist remplie pour ce chantier.</p>
              ) : (
                <ul className="divide-y divide-app-border">
                  {checklists.slice(0, 5).map((c) => (
                    <li key={c.id_checklist} className="flex items-center justify-between gap-3 px-5 py-3.5">
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold text-app-text">{TYPE_CHECKLIST[c.type_checklist] || c.type_checklist}</p>
                        <p className="font-data text-[13px] text-app-muted">{fmtDate(c.date_checklist)}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {c.score !== null && c.score !== undefined && (
                          <Pastille ton={tonScore(parseFloat(c.score))}>{parseFloat(c.score).toFixed(0)} %</Pastille>
                        )}
                        <BadgeDef def={STATUT_CHECKLIST} valeur={c.statut} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panneau>

            <Panneau titre="Incidents récents" compteur={incidents.length} action={lienSuite(`/chantiers/${id}/securite/incidents`, 'Tous les incidents')} corps={false}>
              {incidents.length === 0 ? (
                <p className="px-5 py-8 text-center text-[15px] text-app-muted">Aucun incident déclaré.</p>
              ) : (
                <ul className="divide-y divide-app-border">
                  {incidents.slice(0, 5).map((inc) => (
                    <li key={inc.id_incident} className="flex items-start justify-between gap-3 px-5 py-3.5">
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-app-text truncate">{inc.description}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 font-data text-[13px] text-app-muted">
                          {fmtDate(inc.date_incident)}
                          <Etiquette>{TYPE_INCIDENT[inc.type_incident] || inc.type_incident || '—'}</Etiquette>
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <BadgeDef def={GRAVITE} valeur={inc.gravite} />
                        <BadgeDef def={STATUT_INCIDENT} valeur={inc.statut} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panneau>
          </div>
        </>
      )}

      <Modal isOpen={fenetreChecklist.ouvert} onClose={fenetreChecklist.fermer} title="Nouvelle checklist" size="xl">
        <FormulaireChecklist id={id} onModifie={fenetreChecklist.onModifie} onCancel={fenetreChecklist.fermer}
          onSaved={() => { fenetreChecklist.terminer(); loadData(); }} />
      </Modal>

      <Modal isOpen={fenetreIncident.ouvert} onClose={fenetreIncident.fermer} title="Déclarer un incident" size="lg">
        <FormulaireIncident id={id} onModifie={fenetreIncident.onModifie} onCancel={fenetreIncident.fermer}
          onSaved={() => { fenetreIncident.terminer(); loadData(); }} />
      </Modal>
    </>
  );
}
