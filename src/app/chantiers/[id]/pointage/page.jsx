'use client';

import { use, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Save, Clock, Check, ChevronLeft, ChevronRight, Users, History, MapPin } from 'lucide-react';
import Modal from '../../../components/Modal';
import { Alerte, Chargement, dateSaisie, EnTetePage, EtatVide, useDroits } from '../../../components/app/AppKit';
import { couvre, extensionPourJour, libellePeriode } from '../../../../../lib/affectations';
import { STATUTS_POINTAGE_AVEC_HEURES } from '../../../../../lib/enums';
import { chevauchent, libellePlage } from '../../../../../lib/pointage';
import { estClos } from '../../../../../lib/chantier-statut';
import { useChantier } from '../../../components/chantier/ChantierContext';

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
const fmtMoment = (d) => new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const libelleStatut = (statut) => STATUTS[statut]?.label || statut;

// Version d'un pointage en une ligne : « 08:00-16:00 · Présent · note »
const resumePointage = (p) => [
  STATUTS_POINTAGE_AVEC_HEURES.includes(p.statut) && p.heure_arrivee ? libellePlage(p) : null,
  libelleStatut(p.statut),
  p.note,
].filter(Boolean).join(' · ');

const fmtJour = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

// Affectations du chantier (une ligne par période) regroupées par ouvrier, la plus récente en tête
function parOuvrier(affectations) {
  const ouvriers = new Map();
  for (const a of affectations) {
    if (!ouvriers.has(a.id_ouvrier)) ouvriers.set(a.id_ouvrier, { ...a, periodes: [] });
    ouvriers.get(a.id_ouvrier).periodes.push(a);
  }
  return [...ouvriers.values()];
}

export default function ChantierPointagePage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  const pointer = useDroits()('pointer');
  // Chantier terminé ou annulé : plus de pointage (l'API répond 409 CHANTIER_CLOS) ; l'historique reste lisible
  const { chantier } = useChantier();
  const clos = estClos(chantier?.statut);

  const [date, setDate] = useState(todayISO());
  const [affectations, setAffectations] = useState([]);
  const [pointages, setPointages] = useState({});
  // Plages pointées le même jour sur d'autres chantiers, par ouvrier
  const [ailleurs, setAilleurs] = useState({});
  // Historique ouvert : { ouvrier, lignes } ; lignes null pendant le chargement
  const [historique, setHistorique] = useState(null);
  const [rows, setRows] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState({});
  // Lignes modifiées depuis le dernier enregistrement (ou le chargement du jour)
  const [modifie, setModifie] = useState({});
  const [error, setError] = useState('');
  // Ouvriers de l'équipe dont aucune affectation ne couvre le jour affiché : masqués par défaut
  const [voirHors, setVoirHors] = useState(false);
  // Jour hors affectation : choix demandé avant d'enregistrer
  const [horsPeriode, setHorsPeriode] = useState(null);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/chantiers/${id}/equipe`)
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!ok || !j.success) throw new Error(j.error?.message || "Impossible de charger l'équipe");
        setAffectations(j.data || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  const equipe = useMemo(() => parOuvrier(affectations), [affectations]);
  // Ne change que si la composition de l'équipe change (pas quand une période est étendue)
  const cleEquipe = equipe.map((o) => o.id_ouvrier).join(',');

  // Pointages du jour en base, par ouvrier ; null si la lecture a échoué
  const lirePointages = useCallback(async () => {
    try {
      const res = await fetch(`/api/chantiers/${id}/pointage?date=${date}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message);
      const map = {};
      for (const p of json.data?.pointages || []) map[p.id_ouvrier] = p;
      const autres = {};
      for (const a of json.data?.ailleurs || []) (autres[a.id_ouvrier] ??= []).push(a);
      setPointages(map);
      setAilleurs(autres);
      return map;
    } catch (err) {
      // Sans ce message, des pointages bien enregistrés paraîtraient perdus (lignes vides)
      setError(err.message || 'Impossible de charger les pointages de ce jour. Rechargez la page.');
      return null;
    }
  }, [id, date]);

  // Changement de jour : toutes les lignes repartent de la base (vides si pas de pointage)
  useEffect(() => {
    if (!cleEquipe) return;
    lirePointages().then((map) => {
      if (!map) return;
      setRows(Object.fromEntries(cleEquipe.split(',').map((oid) => [oid, ligneDepuis(map[oid])])));
      setModifie({});
    });
  }, [lirePointages, cleEquipe]);

  const getRow = (oid) => rows[oid] || LIGNE_VIDE;

  // Absent ou congé : pas d'heures de présence, elles sont vidées (l'API les ignorerait)
  const handleRowChange = (oid, field) => (e) => {
    const ligne = { ...getRow(oid), [field]: e.target.value };
    if (field === 'statut' && !STATUTS_POINTAGE_AVEC_HEURES.includes(ligne.statut)) {
      ligne.heure_arrivee = '';
      ligne.heure_depart = '';
    }
    setRows((prev) => ({ ...prev, [oid]: ligne }));
    setModifie((prev) => ({ ...prev, [oid]: true }));
  };

  // horsAffectation : réponse au choix demandé pour un jour hors affectation ('etendre' ou 'jour_seul')
  const handleSave = async (oid, horsAffectation) => {
    // Remplacer un pointage enregistré se confirme (l'ancienne version reste dans l'historique)
    const existant = pointages[oid];
    if (existant && horsAffectation === undefined) {
      const ouvrier = equipe.find((o) => o.id_ouvrier === oid);
      const nom = ouvrier ? `${ouvrier.prenom} ${ouvrier.nom}` : 'cet ouvrier';
      if (!window.confirm(`Remplacer le pointage enregistré de ${nom} (${resumePointage(existant)}) ?`)) return;
    }
    setHorsPeriode(null);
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
          hors_affectation: horsAffectation,
        }),
      });
      const json = await res.json();
      // Jour hors de ses périodes d'affectation : c'est à l'utilisateur de choisir
      if (res.status === 409 && json.error?.code === 'HORS_AFFECTATION') {
        setHorsPeriode(equipe.find((o) => o.id_ouvrier === oid) || null);
        return;
      }
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de l’enregistrement');
      // Affectation étendue côté serveur : même calcul ici, sans recharger l'équipe
      if (horsAffectation === 'etendre') {
        const ouvrier = equipe.find((o) => o.id_ouvrier === oid);
        const extension = ouvrier && extensionPourJour(ouvrier.periodes, date);
        if (extension) {
          setAffectations((prev) => prev.map((a) => (
            a.id_affectation === extension.id_affectation ? { ...a, ...extension } : a)));
        }
      }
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

  const ouvrirHistorique = async (ouvrier) => {
    const p = pointages[ouvrier.id_ouvrier];
    setHistorique({ ouvrier, actuel: p, lignes: null });
    try {
      const res = await fetch(`/api/chantiers/${id}/pointage/historique?id_pointage=${p.id_pointage}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger l’historique');
      setHistorique((h) => h && { ...h, lignes: json.data || [] });
    } catch (err) {
      setHistorique(null);
      setError(err.message);
    }
  };

  const totalHeures = useMemo(
    () => Object.values(pointages).reduce((sum, p) => sum + (parseFloat(p.heures_travaillees) || 0), 0),
    [pointages]
  );
  const presents = Object.values(pointages).filter((p) => p.statut === 'present' || p.statut === 'retard').length;

  // Affectés ce jour-là, ou déjà pointés ce jour ; les autres membres de l'équipe sur demande
  const estCouvert = (o) => o.periodes.some((p) => couvre(p, date));
  const duJour = equipe.filter((o) => estCouvert(o) || pointages[o.id_ouvrier]);
  const horsDuJour = equipe.filter((o) => !estCouvert(o) && !pointages[o.id_ouvrier]);
  const affiches = voirHors ? [...duJour, ...horsDuJour] : duJour;
  const affectesDuJour = equipe.filter(estCouvert).length;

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
          <span>Présents : <span className="font-data font-medium text-app-text">{presents} / {affectesDuJour}</span></span>
          <span className="inline-flex items-center gap-1.5"><Clock className="w-4 h-4 text-app-faint" aria-hidden="true" />Total : <span className="font-data font-medium text-app-text">{fmtHeures(totalHeures)}</span></span>
        </div>
      </div>

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}
      {clos && pointer && (
        <div className="mb-5">
          <Alerte ton="info">Ce chantier est {chantier.statut === 'termine' ? 'terminé' : 'annulé'} : les pointages restent consultables, mais plus aucun ne peut être saisi. L’administrateur peut le rouvrir.</Alerte>
        </div>
      )}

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

          {duJour.length === 0 && !voirHors && (
            <p className="px-5 py-4 text-[15px] text-app-muted">Aucun ouvrier n’est affecté à ce chantier le {fmtJour(date)}.</p>
          )}
          <ul className="divide-y divide-app-border">
            {affiches.map((ouvrier) => {
              const oid = ouvrier.id_ouvrier;
              const row = getRow(oid);
              const heures = calcHeures(row.heure_arrivee, row.heure_depart);
              const isSaving = saving[oid];
              // Déjà en base et pas retouché : la ligne est pointée
              const pointe = Boolean(pointages[oid]) && !modifie[oid];
              const hors = !estCouvert(ouvrier);
              const sansHeures = !STATUTS_POINTAGE_AVEC_HEURES.includes(row.statut);
              // Plages du même jour sur d'autres chantiers, et celle qui chevauche la saisie en cours
              const autresPlages = (ailleurs[oid] || []).filter((a) => STATUTS_POINTAGE_AVEC_HEURES.includes(a.statut) && a.heure_arrivee);
              const conflit = autresPlages.find((a) => chevauchent(a, row));
              const nbModifs = Number(pointages[oid]?.nb_modifications) || 0;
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
                      {hors && (
                        <p className="text-[13px] text-app-accent-text truncate">Hors affectation · {libellePeriode(ouvrier.periodes[0], todayISO())}</p>
                      )}
                      {autresPlages.map((a) => (
                        <p key={a.id_chantier} className="inline-flex items-center gap-1 text-[13px] text-app-muted">
                          <MapPin className="w-3.5 h-3.5 text-app-faint shrink-0" aria-hidden="true" />
                          <span className="truncate">Aussi sur {a.chantier_nom} : <span className="font-data">{libellePlage(a)}</span></span>
                        </p>
                      ))}
                      {conflit && (
                        <p role="alert" className="text-[13px] font-semibold text-app-danger">
                          Chevauche {libellePlage(conflit)} sur {conflit.chantier_nom}
                        </p>
                      )}
                      {nbModifs > 0 && (
                        <button type="button" onClick={() => ouvrirHistorique(ouvrier)} className="inline-flex items-center gap-1 text-[13px] font-semibold text-app-accent-text hover:underline">
                          <History className="w-3.5 h-3.5" aria-hidden="true" /> Modifié {nbModifs} fois
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label htmlFor={`${pfx}-a`} className="lg:sr-only block text-[13px] text-app-muted mb-1">Arrivée</label>
                    <input id={`${pfx}-a`} type="time" value={row.heure_arrivee} onChange={handleRowChange(oid, 'heure_arrivee')} disabled={clos || sansHeures}
                      title={sansHeures ? 'Pas d’heures pour un absent ou un congé' : undefined} className="input-neu h-11 py-2 disabled:opacity-40 disabled:cursor-not-allowed" />
                  </div>
                  <div>
                    <label htmlFor={`${pfx}-d`} className="lg:sr-only block text-[13px] text-app-muted mb-1">Départ</label>
                    <input id={`${pfx}-d`} type="time" value={row.heure_depart} onChange={handleRowChange(oid, 'heure_depart')} disabled={clos || sansHeures}
                      title={sansHeures ? 'Pas d’heures pour un absent ou un congé' : undefined} className="input-neu h-11 py-2 disabled:opacity-40 disabled:cursor-not-allowed" />
                  </div>
                  <div>
                    <label htmlFor={`${pfx}-s`} className="lg:sr-only block text-[13px] text-app-muted mb-1">Statut</label>
                    <div className="relative">
                      <span aria-hidden="true" className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full ${STATUTS[row.statut]?.point || 'bg-app-faint'}`} />
                      <select id={`${pfx}-s`} value={row.statut} onChange={handleRowChange(oid, 'statut')} disabled={clos} className="select-neu h-11 py-2 pl-8 disabled:opacity-60 disabled:cursor-not-allowed">
                        {Object.entries(STATUTS).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor={`${pfx}-n`} className="lg:sr-only block text-[13px] text-app-muted mb-1">Note</label>
                    <input id={`${pfx}-n`} type="text" value={row.note} onChange={handleRowChange(oid, 'note')} placeholder="Observation" disabled={clos} className="input-neu h-11 py-2 disabled:opacity-60 disabled:cursor-not-allowed" />
                  </div>
                  <div className="col-span-2 lg:col-span-1">
                    <button
                      type="button"
                      onClick={() => handleSave(oid)}
                      disabled={clos || isSaving || pointe || Boolean(conflit)}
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
          {horsDuJour.length > 0 && (
            <div className="px-5 py-3 border-t border-app-border bg-app-subtle">
              <button type="button" onClick={() => setVoirHors((v) => !v)} aria-expanded={voirHors} className="text-[15px] font-semibold text-app-accent-text hover:underline">
                {voirHors
                  ? 'Masquer les ouvriers non affectés ce jour'
                  : `Pointer un ouvrier de l’équipe non affecté ce jour (${horsDuJour.length})`}
              </button>
            </div>
          )}
        </div>
      )}

      <Modal isOpen={Boolean(historique)} onClose={() => setHistorique(null)} title="Historique du pointage" size="sm">
        {historique && (
          <div className="space-y-4">
            <p className="text-[15px] text-app-text">
              <strong className="font-semibold">{historique.ouvrier.prenom} {historique.ouvrier.nom}</strong>, le {fmtJour(date)}
            </p>
            <div className="rounded-lg border border-app-border px-4 py-3">
              <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-app-faint">Actuel</p>
              <p className="mt-1 text-[15px] text-app-text">{resumePointage(historique.actuel)}</p>
            </div>
            {historique.lignes === null ? (
              <Chargement texte="Chargement de l’historique…" />
            ) : (
              <ol className="space-y-3">
                {historique.lignes.map((h) => (
                  <li key={h.id_historique} className="rounded-lg border border-app-border px-4 py-3">
                    <p className="text-[15px] text-app-text">{resumePointage(h)}</p>
                    <p className="mt-1 text-[13px] text-app-muted">
                      Saisi par {h.saisi_par || 'un compte supprimé'} · remplacé le {fmtMoment(h.modifie_le)} par {h.modifie_par || 'un compte supprimé'}
                    </p>
                  </li>
                ))}
              </ol>
            )}
            <div className="flex justify-end pt-2">
              <button type="button" onClick={() => setHistorique(null)} className="btn btn-soft">Fermer</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={Boolean(horsPeriode)} onClose={() => setHorsPeriode(null)} title="Jour hors affectation" size="sm">
        {horsPeriode && (
          <div className="space-y-4">
            <p className="text-[15px] text-app-text">
              <strong className="font-semibold">{horsPeriode.prenom} {horsPeriode.nom}</strong> n’est pas affecté à ce chantier
              le {fmtJour(date)}. Affectation : {horsPeriode.periodes.map((p) => libellePeriode(p, todayISO())).join(' ; ')}.
            </p>
            <ul className="space-y-1 text-[14px] text-app-muted">
              <li><strong className="font-semibold text-app-text">Étendre son affectation</strong> : la période est prolongée jusqu’à ce jour (ou avancée à ce jour), il fait partie de l’équipe ce jour-là.</li>
              <li><strong className="font-semibold text-app-text">Ce jour seulement</strong> : le pointage est enregistré, l’affectation ne change pas.</li>
            </ul>
            <div className="flex flex-col sm:flex-row sm:justify-end gap-3 pt-2">
              <button type="button" onClick={() => setHorsPeriode(null)} className="btn btn-soft">Annuler</button>
              <button type="button" onClick={() => handleSave(horsPeriode.id_ouvrier, 'jour_seul')} className="btn btn-soft">Ce jour seulement</button>
              <button type="button" onClick={() => handleSave(horsPeriode.id_ouvrier, 'etendre')} className="btn btn-primary">Étendre son affectation</button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
