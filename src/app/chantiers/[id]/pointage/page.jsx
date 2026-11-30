'use client';

import { use, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Save, Clock, Check, ChevronLeft, ChevronRight, Users } from 'lucide-react';
import { Alerte, Chargement, dateSaisie, EnTetePage, EtatVide, useDroits } from '../../../components/app/AppKit';

const STATUTS = {
  present: { label: 'Présent', point: 'bg-app-success' },
  retard:  { label: 'Retard',  point: 'bg-[var(--st-attente-fg)]' },
  absent:  { label: 'Absent',  point: 'bg-app-danger' },
  conge:   { label: 'Congé',   point: 'bg-app-faint' },
};

const LIGNE_VIDE = { heure_arrivee: '', heure_depart: '', statut: 'present', note: '' };

// Ligne du formulaire à partir d'un pointage en base (vide s'il n'y en a pas)
const ligneDepuis = (p) => (p ? {
  heure_arrivee: p.heure_arrivee?.slice(0, 5) || '',
  heure_depart: p.heure_depart?.slice(0, 5) || '',
  statut: p.statut || 'present',
  note: p.note || '',
} : { ...LIGNE_VIDE });

const todayISO = () => dateSaisie(new Date());

function decalerJour(iso, n) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dateSaisie(d);
}

function calcHeures(arrivee, depart) {
  if (!arrivee || !depart) return null;
  const [hA, mA] = arrivee.split(':').map(Number);
  const [hD, mD] = depart.split(':').map(Number);
  const total = (hD * 60 + mD) - (hA * 60 + mA);
  return total > 0 ? total / 60 : null;
}

const fmtHeures = (h) => `${h.toFixed(2).replace('.', ',')} h`;

export default function ChantierPointagePage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  const pointer = useDroits()('pointer');

  const [date, setDate] = useState(todayISO());
  const [equipe, setEquipe] = useState([]);
  const [pointages, setPointages] = useState({});
  const [rows, setRows] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState({});
  // Lignes modifiées depuis le dernier enregistrement (ou le chargement du jour)
  const [modifie, setModifie] = useState({});
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    fetch(`/api/chantiers/${id}/equipe`)
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!ok || !j.success) throw new Error(j.error?.message || "Impossible de charger l'équipe");
        setEquipe(j.data || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  // Pointages du jour en base, par ouvrier ; null si la lecture a échoué
  const lirePointages = useCallback(async () => {
    try {
      const res = await fetch(`/api/chantiers/${id}/pointage?date=${date}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message);
      const map = {};
      for (const p of json.data || []) map[p.id_ouvrier] = p;
      setPointages(map);
      return map;
    } catch (err) {
      // Sans ce message, des pointages bien enregistrés paraîtraient perdus (lignes vides)
      setError(err.message || 'Impossible de charger les pointages de ce jour. Rechargez la page.');
      return null;
    }
  }, [id, date]);

  // Changement de jour : toutes les lignes repartent de la base (vides si pas de pointage)
  useEffect(() => {
    if (!equipe.length) return;
    lirePointages().then((map) => {
      if (!map) return;
      setRows(Object.fromEntries(equipe.map((o) => [o.id_ouvrier, ligneDepuis(map[o.id_ouvrier])])));
      setModifie({});
    });
  }, [lirePointages, equipe]);

  const getRow = (oid) => rows[oid] || LIGNE_VIDE;

  const handleRowChange = (oid, field) => (e) => {
    setRows((prev) => ({ ...prev, [oid]: { ...getRow(oid), [field]: e.target.value } }));
    setModifie((prev) => ({ ...prev, [oid]: true }));
  };

  const handleSave = async (oid) => {
    setSaving((prev) => ({ ...prev, [oid]: true }));
    setError('');
    const row = getRow(oid);
    try {
      const res = await fetch(`/api/chantiers/${id}/pointage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_ouvrier: oid,
          date_pointage: date,
          heure_arrivee: row.heure_arrivee || null,
          heure_depart: row.heure_depart || null,
          statut: row.statut,
          note: row.note || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de l’enregistrement');
      // Seule la ligne enregistrée est relue : les saisies en cours sur les autres lignes restent
      const map = await lirePointages();
      if (map) {
        setRows((prev) => ({ ...prev, [oid]: ligneDepuis(map[oid]) }));
        setModifie((prev) => ({ ...prev, [oid]: false }));
      }
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setSaving((prev) => ({ ...prev, [oid]: false }));
    }
  };

  const totalHeures = useMemo(
    () => Object.values(pointages).reduce((sum, p) => sum + (parseFloat(p.heures_travaillees) || 0), 0),
    [pointages]
  );
  const presents = Object.values(pointages).filter((p) => p.statut === 'present' || p.statut === 'retard').length;

  const btnJour = 'w-11 h-11 flex items-center justify-center rounded-lg border border-app-border-strong bg-app-surface text-app-muted hover:bg-app-hover hover:text-app-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent';

  return (
    <>
      <EnTetePage titre="Pointage" description="Présences et heures de travail, ouvrier par ouvrier." />

      <div className="rounded-xl border border-app-border bg-app-surface px-5 py-4 mb-5 flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setDate((d) => decalerJour(d, -1))} className={btnJour} aria-label="Jour précédent"><ChevronLeft className="w-5 h-5" /></button>
          <label htmlFor="pt-date" className="sr-only">Date du pointage</label>
          {/* Une présence se pointe le jour même ou après coup, jamais à l'avance */}
          <input id="pt-date" type="date" value={date} max={todayISO()} onChange={(e) => e.target.value && e.target.value <= todayISO() && setDate(e.target.value)} className="input-neu h-11 w-auto" />
          <button type="button" onClick={() => setDate((d) => decalerJour(d, 1))} disabled={date >= todayISO()} className={`${btnJour} disabled:opacity-40 disabled:pointer-events-none`} aria-label="Jour suivant"><ChevronRight className="w-5 h-5" /></button>
          {date !== todayISO() && (
            <button type="button" onClick={() => setDate(todayISO())} className="ml-1 text-[15px] font-semibold text-app-accent-text hover:underline">Aujourd’hui</button>
          )}
        </div>
        <div className="sm:ml-auto flex flex-wrap items-center gap-x-6 gap-y-1 text-[15px] text-app-muted">
          <span>Présents : <span className="font-data font-medium text-app-text">{presents} / {equipe.length}</span></span>
          <span className="inline-flex items-center gap-1.5"><Clock className="w-4 h-4 text-app-faint" aria-hidden="true" />Total : <span className="font-data font-medium text-app-text">{fmtHeures(totalHeures)}</span></span>
        </div>
      </div>

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement de l'équipe…" />
      ) : !pointer ? (
        <EtatVide icone={Clock} titre="Pointage réservé" texte="Le pointage est saisi par l’administrateur, le chef de chantier ou le conducteur de travaux." />
      ) : equipe.length === 0 ? (
        <EtatVide icone={Users} titre="Aucun ouvrier affecté" texte="Affectez d’abord des ouvriers à ce chantier pour pointer leurs heures."
          action={<Link href={`/chantiers/${id}/equipe`} className="btn btn-primary">Gérer l’équipe</Link>} />
      ) : (
        <div className="rounded-xl bg-app-surface border border-app-border overflow-hidden">
          <div className="hidden lg:grid grid-cols-[2fr_8rem_8rem_10rem_2fr_9rem] gap-4 px-5 py-3 bg-app-subtle border-b border-app-border text-[13px] font-semibold uppercase tracking-[0.06em] text-app-muted">
            <span>Ouvrier</span><span>Arrivée</span><span>Départ</span><span>Statut</span><span>Note</span><span className="sr-only">Action</span>
          </div>

          <ul className="divide-y divide-app-border">
            {equipe.map((ouvrier) => {
              const oid = ouvrier.id_ouvrier;
              const row = getRow(oid);
              const heures = calcHeures(row.heure_arrivee, row.heure_depart);
              const isSaving = saving[oid];
              // Déjà en base et pas retouché : la ligne est pointée
              const pointe = Boolean(pointages[oid]) && !modifie[oid];
              const pfx = `pt-${oid}`;

              return (
                <li key={oid} className="grid gap-3 lg:gap-4 grid-cols-2 lg:grid-cols-[2fr_8rem_8rem_10rem_2fr_9rem] items-end lg:items-center px-5 py-4">
                  <div className="col-span-2 lg:col-span-1 flex items-center gap-3 min-w-0">
                    <div aria-hidden="true" className="w-10 h-10 rounded-full bg-app-subtle border border-app-border flex items-center justify-center text-app-text font-semibold text-[13px] shrink-0">
                      {ouvrier.prenom?.charAt(0)}{ouvrier.nom?.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-app-text truncate">{ouvrier.prenom} {ouvrier.nom}</p>
                      <p className="text-[13px] text-app-muted truncate">
                        {ouvrier.role_chantier || ouvrier.poste || '—'}
                        {heures && <span className="font-data text-app-text"> · {fmtHeures(heures)}</span>}
                      </p>
                    </div>
                  </div>

                  <div>
                    <label htmlFor={`${pfx}-a`} className="lg:sr-only block text-[13px] text-app-muted mb-1">Arrivée</label>
                    <input id={`${pfx}-a`} type="time" value={row.heure_arrivee} onChange={handleRowChange(oid, 'heure_arrivee')} className="input-neu h-11 py-2" />
                  </div>
                  <div>
                    <label htmlFor={`${pfx}-d`} className="lg:sr-only block text-[13px] text-app-muted mb-1">Départ</label>
                    <input id={`${pfx}-d`} type="time" value={row.heure_depart} onChange={handleRowChange(oid, 'heure_depart')} className="input-neu h-11 py-2" />
                  </div>
                  <div>
                    <label htmlFor={`${pfx}-s`} className="lg:sr-only block text-[13px] text-app-muted mb-1">Statut</label>
                    <div className="relative">
                      <span aria-hidden="true" className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full ${STATUTS[row.statut]?.point || 'bg-app-faint'}`} />
                      <select id={`${pfx}-s`} value={row.statut} onChange={handleRowChange(oid, 'statut')} className="select-neu h-11 py-2 pl-8">
                        {Object.entries(STATUTS).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor={`${pfx}-n`} className="lg:sr-only block text-[13px] text-app-muted mb-1">Note</label>
                    <input id={`${pfx}-n`} type="text" value={row.note} onChange={handleRowChange(oid, 'note')} placeholder="Observation" className="input-neu h-11 py-2" />
                  </div>
                  <div className="col-span-2 lg:col-span-1">
                    <button
                      type="button"
                      onClick={() => handleSave(oid)}
                      disabled={isSaving || pointe}
                      className={`btn w-full h-11 ${pointe ? 'btn-soft text-app-success disabled:opacity-100' : 'btn-primary'}`}
                      aria-label={pointe
                        ? `Pointage de ${ouvrier.prenom} ${ouvrier.nom} enregistré`
                        : `Enregistrer le pointage de ${ouvrier.prenom} ${ouvrier.nom}`}
                    >
                      {pointe ? <Check className="w-4 h-4" aria-hidden="true" /> : <Save className="w-4 h-4" aria-hidden="true" />}
                      {isSaving ? 'Envoi…' : pointe ? 'Pointé' : pointages[oid] ? 'Mettre à jour' : 'Enregistrer'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
