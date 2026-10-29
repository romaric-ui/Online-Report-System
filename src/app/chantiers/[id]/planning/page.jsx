'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Clock, AlertTriangle, Calendar, Link2, BarChart3 } from 'lucide-react';
import { Alerte, Champ, Chargement, EnTetePage, EtatVide, GrilleKpi, Kpi, Panneau, useDroits } from '../../../components/app/AppKit';

// ─── Constantes Gantt ───────────────────────────────────────────────────────
const LEFT_WIDTH    = 220;
const ROW_HEIGHT    = 44;
const BAR_HEIGHT    = 24;
const HEADER_HEIGHT = 44;
const JALON_ROW_H   = 64;

const PX_PER_DAY = { day: 40, week: 8, month: 2 };
const TICK_STEP  = { day: 7, week: 30, month: 90 };

// Couleurs du diagramme : rôles du thème, pour suivre le mode clair ou sombre
const C = {
  surface:  'var(--app-surface)',
  subtle:   'var(--app-subtle)',
  border:   'var(--app-border)',
  strong:   'var(--app-border-strong)',
  text:     'var(--app-text)',
  muted:    'var(--app-muted)',
  faint:    'var(--app-faint)',
  danger:   'var(--app-danger)',
  success:  'var(--app-success)',
  attente:  'var(--st-attente-fg)',
};

const BARRE = {
  normal:   { bg: 'var(--st-neutre-bg)', bord: 'var(--app-border-strong)', texte: 'var(--st-neutre-fg)' },
  critique: { bg: 'var(--st-alerte-bg)', bord: 'var(--app-danger)', texte: 'var(--st-alerte-fg)' },
};

const ZOOMS = [['day', 'Jour'], ['week', 'Semaine'], ['month', 'Mois']];

function formatTickDate(dayOffset, projectStartDate) {
  const d = new Date(projectStartDate || Date.now());
  d.setDate(d.getDate() + dayOffset);
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function jalonOffsetDays(jalon, projectStartDate) {
  if (!projectStartDate) return 0;
  const diff = new Date(jalon.date_prevue) - new Date(projectStartDate);
  return Math.round(diff / 86400000);
}

const couleurJalon = (statut) => (statut === 'atteint' ? C.success : statut === 'en_retard' ? C.danger : C.attente);

const DEP_VIDE = { id_predecesseur: '', id_successeur: '', type_lien: 'FS', delai_jours: 0 };

// ─── Page ────────────────────────────────────────────────────────────────────
export default function ChantierPlanningPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  const gerer = useDroits()('gererChantier');

  const [planning, setPlanning] = useState(null);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [zoom, setZoom]         = useState('week');

  const [depForm, setDepForm]     = useState(DEP_VIDE);
  const [savingDep, setSavingDep] = useState(false);
  const [depError, setDepError]   = useState('');

  const fetchPlanning = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res  = await fetch(`/api/chantiers/${id}/planning`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger le planning');
      setPlanning(json.data);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchPlanning(); }, [fetchPlanning]);

  const handleAddDep = async (e) => {
    e.preventDefault();
    setDepError('');
    if (depForm.id_predecesseur && depForm.id_predecesseur === depForm.id_successeur) {
      setDepError('Une tâche ne peut pas dépendre d’elle-même.');
      return;
    }
    setSavingDep(true);
    try {
      const res = await fetch(`/api/chantiers/${id}/planning`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_predecesseur: parseInt(depForm.id_predecesseur, 10),
          id_successeur:   parseInt(depForm.id_successeur,   10),
          type_lien:       depForm.type_lien,
          delai_jours:     parseInt(depForm.delai_jours, 10) || 0,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur');
      setDepForm(DEP_VIDE);
      fetchPlanning();
    } catch (err) {
      setDepError(err.message || 'Erreur inattendue');
    } finally {
      setSavingDep(false);
    }
  };

  const setDep = (field) => (e) => setDepForm((p) => ({ ...p, [field]: e.target.value }));

  // ─── Données dérivées ────────────────────────────────────────────────────
  const taches      = planning?.taches      || [];
  const dependances = planning?.dependances || [];
  const jalons      = planning?.jalons      || [];
  const resume      = planning?.resume      || {};

  const pxPerDay   = PX_PER_DAY[zoom];
  const tickStep   = TICK_STEP[zoom];
  const totalDays  = Math.max(resume.duree_totale || 0, 30);
  const ganttWidth = totalDays * pxPerDay + 120;

  const ticks = [];
  for (let d = 0; d <= totalDays + tickStep; d += tickStep) ticks.push(d);

  const jalonsPositioned = jalons.map((j) => ({ ...j, _offsetDays: jalonOffsetDays(j, resume.date_debut_projet) }));
  const taskIndexMap = new Map(taches.map((t, i) => [t.id_tache, i]));

  const finEstimee = resume.date_fin_estimee
    ? new Date(resume.date_fin_estimee).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
    : '—';

  // ─── Rendu ───────────────────────────────────────────────────────────────
  return (
    <>
      <EnTetePage titre="Planning" description="Diagramme de Gantt, chemin critique et dépendances entre les tâches." />

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement du planning…" />
      ) : error && !planning ? null : (
        <>
          <GrilleKpi colonnes="grid-cols-1 sm:grid-cols-3">
            <Kpi label="Durée totale" valeur={`${resume.duree_totale || 0} j`} icone={Clock} />
            <Kpi label="Tâches critiques" valeur={resume.nb_taches_critiques || 0} sous="marge nulle" ton={(resume.nb_taches_critiques || 0) > 0 ? 'alerte' : 'neutre'} icone={AlertTriangle} />
            <Kpi label="Fin estimée" valeur={finEstimee} icone={Calendar} />
          </GrilleKpi>

          {taches.length === 0 ? (
            <EtatVide
              icone={BarChart3}
              titre="Aucune tâche à planifier"
              texte="Créez les tâches du chantier avec leurs dates pour obtenir le diagramme de Gantt."
              action={<Link href={`/chantiers/${id}/taches`} className="btn btn-primary">Créer des tâches</Link>}
            />
          ) : (
            <Panneau
              titre="Diagramme de Gantt"
              compteur={`${taches.length} tâche${taches.length > 1 ? 's' : ''} · ${dependances.length} dépendance${dependances.length > 1 ? 's' : ''}`}
              action={
                <div role="group" aria-label="Échelle de temps" className="flex rounded-lg border border-app-border-strong overflow-hidden">
                  {ZOOMS.map(([z, label]) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setZoom(z)}
                      aria-pressed={zoom === z}
                      className={`h-10 px-4 text-[14px] font-semibold border-l first:border-l-0 border-app-border-strong transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-app-accent ${zoom === z ? 'bg-app-accent text-app-on-accent' : 'bg-app-surface text-app-text hover:bg-app-hover'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              }
              className="mb-6"
            >
              {/* Légende */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-4 text-[13px] text-app-muted">
                <span className="flex items-center gap-2"><span aria-hidden="true" style={{ width: 18, height: 12, borderRadius: 3, background: BARRE.normal.bg, border: `1px solid ${BARRE.normal.bord}` }} />Normale</span>
                <span className="flex items-center gap-2"><span aria-hidden="true" style={{ width: 18, height: 12, borderRadius: 3, background: BARRE.critique.bg, border: `1px solid ${BARRE.critique.bord}` }} />Critique</span>
                <span className="flex items-center gap-2"><span aria-hidden="true" style={{ width: 18, height: 4, borderRadius: 2, background: C.strong }} />Marge</span>
                <span className="flex items-center gap-2"><span aria-hidden="true" style={{ width: 10, height: 10, background: C.attente, transform: 'rotate(45deg)' }} />Jalon</span>
              </div>

              <div style={{ overflow: 'auto', maxHeight: 580, border: `1px solid ${C.border}`, borderRadius: 8 }}>
                <div style={{ minWidth: LEFT_WIDTH + ganttWidth }}>

                  {/* Frise temporelle (collée en haut) */}
                  <div style={{ display: 'flex', height: HEADER_HEIGHT, position: 'sticky', top: 0, zIndex: 20, background: C.subtle, borderBottom: `1px solid ${C.border}` }}>
                    <div style={{
                      minWidth: LEFT_WIDTH, position: 'sticky', left: 0, zIndex: 21, background: C.subtle,
                      borderRight: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', paddingLeft: 14,
                      fontWeight: 600, fontSize: 13, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.06em',
                    }}>
                      Tâche
                    </div>
                    <div style={{ position: 'relative', flex: 1, minWidth: ganttWidth }}>
                      {ticks.map((day) => (
                        <div key={day} style={{ position: 'absolute', left: day * pxPerDay, top: 0, bottom: 0, borderLeft: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', paddingLeft: 4 }}>
                          <span className="font-data" style={{ fontSize: 12, color: C.muted, whiteSpace: 'nowrap' }}>
                            {formatTickDate(day, resume.date_debut_projet)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Lignes de tâches */}
                  <div style={{ position: 'relative' }}>
                    {taches.map((t, i) => {
                      const rowBg      = i % 2 === 0 ? C.surface : C.subtle;
                      const barre      = t.est_critique ? BARRE.critique : BARRE.normal;
                      const barLeft    = (t.ES || 0) * pxPerDay;
                      const barWidth   = Math.max((t.duree_jours || 0) * pxPerDay, pxPerDay > 4 ? 4 : 2);
                      const margeLeft  = (t.EF || 0) * pxPerDay;
                      const margeWidth = (t.marge_jours || 0) * pxPerDay;

                      return (
                        <div key={t.id_tache} style={{ display: 'flex', height: ROW_HEIGHT, borderBottom: `1px solid ${C.border}`, background: rowBg }}>
                          {/* Nom de la tâche (collé à gauche) */}
                          <div style={{
                            minWidth: LEFT_WIDTH, maxWidth: LEFT_WIDTH, position: 'sticky', left: 0, zIndex: 10, background: rowBg,
                            borderRight: `1px solid ${C.border}`, display: 'flex', alignItems: 'center',
                            paddingLeft: 12, paddingRight: 8, gap: 6, overflow: 'hidden',
                          }}>
                            {t.est_critique && (
                              <span aria-label="Tâche critique" style={{ width: 8, height: 8, borderRadius: '50%', background: C.danger, flexShrink: 0 }} />
                            )}
                            <span title={t.nom} style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: C.text }}>
                              {t.nom}
                            </span>
                            {(t.duree_jours || 0) > 0 && (
                              <span className="font-data" style={{ marginLeft: 'auto', fontSize: 12, color: C.faint, flexShrink: 0 }}>
                                {t.duree_jours} j
                              </span>
                            )}
                          </div>

                          {/* Zone des barres */}
                          <div style={{ position: 'relative', flex: 1, minWidth: ganttWidth }}>
                            {ticks.map((day) => (
                              <div key={day} style={{ position: 'absolute', left: day * pxPerDay, top: 0, bottom: 0, borderLeft: `1px solid ${C.border}` }} />
                            ))}

                            <div
                              title={`${t.nom} · ${t.duree_jours || 0} j${t.est_critique ? ' · critique' : ''}`}
                              style={{
                                position: 'absolute', left: barLeft, top: (ROW_HEIGHT - BAR_HEIGHT) / 2,
                                width: barWidth, height: BAR_HEIGHT, background: barre.bg, border: `1px solid ${barre.bord}`,
                                borderRadius: 4, display: 'flex', alignItems: 'center', paddingLeft: 6, overflow: 'hidden',
                              }}
                            >
                              {barWidth > 60 && (
                                <span style={{ fontSize: 12, fontWeight: 600, color: barre.texte, whiteSpace: 'nowrap' }}>{t.nom}</span>
                              )}
                            </div>

                            {margeWidth > 0 && (
                              <div style={{
                                position: 'absolute', left: margeLeft, top: (ROW_HEIGHT + BAR_HEIGHT) / 2 - 3,
                                width: margeWidth, height: 4, background: C.strong, borderRadius: 2,
                              }} />
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* Flèches de dépendance */}
                    <svg
                      aria-hidden="true"
                      style={{
                        position: 'absolute', top: 0, left: LEFT_WIDTH, width: ganttWidth,
                        height: taches.length * ROW_HEIGHT, pointerEvents: 'none', overflow: 'visible', zIndex: 15,
                      }}
                    >
                      <defs>
                        <marker id="gantt-arrow" markerWidth="7" markerHeight="6" refX="7" refY="3" orient="auto">
                          <polygon points="0 0, 7 3, 0 6" style={{ fill: C.faint }} />
                        </marker>
                      </defs>
                      {dependances.map((dep, idx) => {
                        const predIdx = taskIndexMap.get(dep.id_predecesseur);
                        const succIdx = taskIndexMap.get(dep.id_successeur);
                        if (predIdx === undefined || succIdx === undefined) return null;
                        const pred = taches[predIdx];
                        const succ = taches[succIdx];
                        const x1 = (pred.EF || 0) * pxPerDay;
                        const y1 = predIdx * ROW_HEIGHT + ROW_HEIGHT / 2;
                        const x2 = (succ.ES || 0) * pxPerDay;
                        const y2 = succIdx * ROW_HEIGHT + ROW_HEIGHT / 2;
                        const bend = Math.min(40, Math.abs(x2 - x1) / 2);
                        return (
                          <path
                            key={idx}
                            d={`M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`}
                            style={{ stroke: C.faint }}
                            strokeWidth="1.5"
                            fill="none"
                            markerEnd="url(#gantt-arrow)"
                          />
                        );
                      })}
                    </svg>
                  </div>

                  {/* Ligne des jalons */}
                  {jalonsPositioned.length > 0 && (
                    <div style={{ display: 'flex', height: JALON_ROW_H, borderTop: `1px solid ${C.border}`, background: C.subtle }}>
                      <div style={{
                        minWidth: LEFT_WIDTH, position: 'sticky', left: 0, zIndex: 10, background: C.subtle,
                        borderRight: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', paddingLeft: 12,
                        fontSize: 13, fontWeight: 600, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.06em',
                      }}>
                        Jalons
                      </div>
                      <div style={{ position: 'relative', flex: 1, minWidth: ganttWidth }}>
                        {jalonsPositioned.map((j) => {
                          const couleur = couleurJalon(j.statut);
                          return (
                            <div key={j.id_jalon} style={{ position: 'absolute', left: j._offsetDays * pxPerDay, top: 0, transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                              <div style={{ width: 1, height: JALON_ROW_H, background: couleur, opacity: 0.5, position: 'absolute', top: 0 }} />
                              <div style={{ width: 14, height: 14, background: couleur, transform: 'rotate(45deg)', marginTop: 8, position: 'relative', zIndex: 1 }} />
                              <div style={{ marginTop: 8, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', color: C.text, background: C.subtle, padding: '0 4px', position: 'relative', zIndex: 1 }}>
                                {j.nom}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </Panneau>
          )}

          {/* Dépendances */}
          {taches.length >= 2 && (gerer || dependances.length > 0) && (
            <Panneau titre="Dépendances" compteur={dependances.length}>
              {gerer && <>
              <p className="text-[15px] text-app-muted mb-4">Indiquez quelle tâche doit précéder quelle autre pour calculer le chemin critique.</p>
              <form onSubmit={handleAddDep} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_14rem_8rem_auto] items-end">
                <Champ label="Prédécesseur *" htmlFor="dep-pred">
                  <select id="dep-pred" required value={depForm.id_predecesseur} onChange={setDep('id_predecesseur')} className="select-neu">
                    <option value="">Sélectionner</option>
                    {taches.map((t) => <option key={t.id_tache} value={t.id_tache}>{t.nom}</option>)}
                  </select>
                </Champ>
                <Champ label="Successeur *" htmlFor="dep-succ">
                  <select id="dep-succ" required value={depForm.id_successeur} onChange={setDep('id_successeur')} className="select-neu">
                    <option value="">Sélectionner</option>
                    {taches.map((t) => <option key={t.id_tache} value={t.id_tache}>{t.nom}</option>)}
                  </select>
                </Champ>
                <Champ label="Type de lien" htmlFor="dep-type">
                  <select id="dep-type" value={depForm.type_lien} onChange={setDep('type_lien')} className="select-neu">
                    <option value="FS">FS · fin → début</option>
                    <option value="FF">FF · fin → fin</option>
                    <option value="SS">SS · début → début</option>
                    <option value="SF">SF · début → fin</option>
                  </select>
                </Champ>
                <Champ label="Délai (jours)" htmlFor="dep-delai">
                  <input id="dep-delai" type="number" min="0" value={depForm.delai_jours} onChange={setDep('delai_jours')} className="input-neu" />
                </Champ>
                <button type="submit" disabled={savingDep} className="btn btn-primary h-11">
                  <Link2 className="w-4 h-4" aria-hidden="true" />
                  {savingDep ? 'Ajout…' : 'Ajouter'}
                </button>
              </form>
              {depError && <div className="mt-4"><Alerte>{depError}</Alerte></div>}
              </>}

              {dependances.length > 0 && (
                <ul className={`${gerer ? 'mt-6 ' : ''}rounded-lg border border-app-border divide-y divide-app-border`}>
                  {dependances.map((dep, i) => {
                    const pred = taches.find((t) => t.id_tache === dep.id_predecesseur);
                    const succ = taches.find((t) => t.id_tache === dep.id_successeur);
                    return (
                      <li key={i} className="flex items-center gap-3 px-4 py-3 text-[15px] min-w-0">
                        <span className="font-medium text-app-text truncate">{pred?.nom || `#${dep.id_predecesseur}`}</span>
                        <span className="text-app-faint shrink-0" aria-label="précède">→</span>
                        <span className="font-medium text-app-text truncate">{succ?.nom || `#${dep.id_successeur}`}</span>
                        <span className="ml-auto shrink-0 font-data text-[12px] font-medium rounded border border-app-border-strong px-1.5 py-0.5 text-app-muted">{dep.type_lien}</span>
                        {(dep.delai_jours || 0) > 0 && <span className="shrink-0 font-data text-[13px] text-app-muted">+{dep.delai_jours} j</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panneau>
          )}
        </>
      )}
    </>
  );
}
