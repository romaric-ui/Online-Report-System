"use client";

import { use, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Plus, Search, CheckSquare, Trash2, Edit3, Upload } from "lucide-react";
import Modal from "../../../components/Modal";
import StatutBadge from "../../../components/StatutBadge";
import {
  Alerte, Champ, Chargement, dateSaisie, EnTetePage, EtatVide, GrilleKpi, Kpi, Priorite, PRIORITES, Progression, useDroits,
} from "../../../components/app/AppKit";
import { useChantier } from "../../../components/chantier/ChantierContext";
import { erreurAvancement } from "../../../../../lib/taches";

const STATUTS = [
  { value: "a_faire",    label: "À faire" },
  { value: "en_cours",   label: "En cours" },
  { value: "en_attente", label: "En attente" },
  { value: "termine",    label: "Terminé" },
];

const fmtDate = (d) => d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "—";

const EMPTY_FORM = {
  nom: "", description: "", lot: "", date_debut: "", date_fin_prevue: "",
  duree_jours: 1, priorite: "normale", statut: "a_faire", pourcentage: 0,
};

export default function TachesPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  const { recharger } = useChantier();
  const gerer = useDroits()("gererChantier");

  const [tasks, setTasks] = useState([]);
  const [lots, setLots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [filterStatut, setFilterStatut] = useState("");
  const [filterPriorite, setFilterPriorite] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editTask, setEditTask] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`/api/chantiers/${id}/taches`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || "Impossible de charger les tâches.");
      const data = Array.isArray(json.data) ? json.data : [];
      setTasks(data);
      setLots([...new Set(data.filter((t) => t.lot_nom).map((t) => t.lot_nom))].sort());
    } catch (err) {
      setTasks([]);
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { loadTasks(); }, [loadTasks]);

  const filtered = tasks.filter((t) => {
    if (filterStatut && t.statut !== filterStatut) return false;
    if (filterPriorite && t.priorite !== filterPriorite) return false;
    if (search && !t.nom.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const stats = {
    total: tasks.length,
    en_cours: tasks.filter((t) => t.statut === "en_cours").length,
    termine: tasks.filter((t) => t.statut === "termine").length,
    urgentes: tasks.filter((t) => t.priorite === "urgente" || t.priorite === "haute").length,
  };

  function openCreate() {
    setEditTask(null);
    setForm(EMPTY_FORM);
    setError("");
    setShowModal(true);
  }

  function openEdit(task) {
    setEditTask(task);
    setForm({
      nom: task.nom || "",
      description: task.description || "",
      lot: task.lot_nom || "",
      date_debut: dateSaisie(task.date_debut),
      date_fin_prevue: dateSaisie(task.date_fin_prevue),
      duree_jours: task.duree_jours || 1,
      priorite: task.priorite || "normale",
      statut: task.statut || "a_faire",
      pourcentage: task.pourcentage || 0,
    });
    setError("");
    setShowModal(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.nom.trim()) return setError("Le nom est obligatoire.");
    if (form.date_debut && form.date_fin_prevue && form.date_fin_prevue < form.date_debut) {
      return setError("La date de fin doit être postérieure ou égale à la date de début.");
    }
    const erreurPct = erreurAvancement(form.statut, parseFloat(form.pourcentage));
    if (erreurPct) return setError(`${erreurPct}.`);
    setSaving(true);
    setError("");

    try {
      const body = { ...form, duree_jours: parseInt(form.duree_jours, 10), pourcentage: parseFloat(form.pourcentage) };
      const res = await fetch(`/api/chantiers/${id}/taches`, {
        method: editTask ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editTask ? { id_tache: editTask.id_tache, ...body } : body),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error?.message || d.message || "Erreur"); }
      setShowModal(false);
      loadTasks();
      recharger();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(task) {
    if (!confirm(`Supprimer la tâche « ${task.nom} » ?`)) return;
    try {
      const res = await fetch(`/api/chantiers/${id}/taches`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_tache: task.id_tache }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error?.message || d.message || "Suppression impossible");
      }
      loadTasks();
      recharger();
    } catch (err) {
      alert(err.message);
    }
  }

  const set = (champ) => (e) => setForm({ ...form, [champ]: e.target.value });
  // Statut choisi : avancement ajusté quand il n'a plus de sens (à faire → 0 %, terminé → 100 %)
  const choisirStatut = (e) => {
    const statut = e.target.value;
    const pct = parseFloat(form.pourcentage) || 0;
    setForm({ ...form, statut, pourcentage: statut === "a_faire" ? 0 : statut === "termine" ? 100 : pct >= 100 ? 99 : pct });
  };

  return (
    <>
      <EnTetePage
        titre="Tâches"
        description={`${stats.total} tâche${stats.total > 1 ? "s" : ""} au total`}
        actions={gerer && <>
          <Link href="/import-taches" className="btn btn-soft"><Upload className="w-4 h-4" aria-hidden="true" /> Importer</Link>
          <button type="button" onClick={openCreate} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Nouvelle tâche</button>
        </>}
      />

      <GrilleKpi>
        <Kpi label="Total" valeur={stats.total} />
        <Kpi label="En cours" valeur={stats.en_cours} ton="accent" />
        <Kpi label="Terminées" valeur={stats.termine} ton="ok" />
        <Kpi label="Urgentes ou hautes" valeur={stats.urgentes} ton={stats.urgentes ? "alerte" : "neutre"} />
      </GrilleKpi>

      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-faint" aria-hidden="true" />
          <input
            type="search" placeholder="Rechercher une tâche" aria-label="Rechercher une tâche"
            value={search} onChange={(e) => setSearch(e.target.value)}
            className="input-neu pl-10"
          />
        </div>
        <select value={filterStatut} onChange={(e) => setFilterStatut(e.target.value)} aria-label="Filtrer par statut" className="select-neu sm:w-48">
          <option value="">Tous les statuts</option>
          {STATUTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <select value={filterPriorite} onChange={(e) => setFilterPriorite(e.target.value)} aria-label="Filtrer par priorité" className="select-neu sm:w-48">
          <option value="">Toutes les priorités</option>
          {Object.entries(PRIORITES).map(([v, p]) => <option key={v} value={v}>{p.label}</option>)}
        </select>
      </div>

      {loadError && <div className="mb-5"><Alerte>{loadError}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement des tâches…" />
      ) : filtered.length === 0 ? (
        <EtatVide
          icone={CheckSquare}
          titre={tasks.length === 0 ? "Aucune tâche pour ce chantier" : "Aucune tâche ne correspond aux filtres"}
          action={gerer && tasks.length === 0 && (
            <button type="button" onClick={openCreate} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Créer une première tâche</button>
          )}
        />
      ) : (
        <ul className="rounded-xl border border-app-border bg-app-surface divide-y divide-app-border">
          {filtered.map((task) => (
            <li key={task.id_tache} className="px-5 py-4 hover:bg-app-hover transition-colors">
              <div className="flex items-start gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[17px] font-semibold text-app-text">{task.nom}</p>
                    {task.lot_nom && (
                      <span className="rounded-full border border-app-border px-2 py-0.5 text-[13px] text-app-muted">{task.lot_nom}</span>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[15px] text-app-muted">
                    <StatutBadge statut={task.statut} />
                    <Priorite priorite={task.priorite} />
                    <span className="font-data text-[13px]">{fmtDate(task.date_debut)} → {fmtDate(task.date_fin_prevue)}</span>
                    <span className="font-data text-[13px]">{task.duree_jours || 1} j</span>
                  </div>
                  <Progression valeur={task.pourcentage} label={`Avancement de ${task.nom}`} className="mt-3 max-w-md" />
                </div>

                {gerer && <div className="flex gap-1 shrink-0">
                  <button type="button" onClick={() => openEdit(task)} aria-label={`Modifier ${task.nom}`}
                    className="w-10 h-10 flex items-center justify-center rounded-lg text-app-faint hover:bg-app-subtle hover:text-app-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent">
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => handleDelete(task)} aria-label={`Supprimer ${task.nom}`}
                    className="w-10 h-10 flex items-center justify-center rounded-lg text-app-faint hover:bg-app-danger-soft hover:text-app-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editTask ? "Modifier la tâche" : "Nouvelle tâche"}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Alerte>{error}</Alerte>

          <Champ label="Nom *" htmlFor="t-nom">
            <input id="t-nom" type="text" value={form.nom} onChange={set("nom")} placeholder="Ex. : fondations bâtiment A" className="input-neu" autoFocus />
          </Champ>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Champ label="Lot" htmlFor="t-lot">
              <input id="t-lot" type="text" value={form.lot} onChange={set("lot")} placeholder="Ex. : gros œuvre" list="lots-list" className="input-neu" />
              <datalist id="lots-list">{lots.map((l) => <option key={l} value={l} />)}</datalist>
            </Champ>
            <Champ label="Durée (jours)" htmlFor="t-duree">
              <input id="t-duree" type="number" min="1" value={form.duree_jours} onChange={set("duree_jours")} className="input-neu" />
            </Champ>
            <Champ label="Date de début" htmlFor="t-debut">
              <input id="t-debut" type="date" value={form.date_debut} onChange={set("date_debut")} className="input-neu" />
            </Champ>
            <Champ label="Fin prévue" htmlFor="t-fin">
              <input id="t-fin" type="date" value={form.date_fin_prevue} onChange={set("date_fin_prevue")} className="input-neu" />
            </Champ>
            <Champ label="Priorité" htmlFor="t-prio">
              <select id="t-prio" value={form.priorite} onChange={set("priorite")} className="select-neu">
                {Object.entries(PRIORITES).map(([v, p]) => <option key={v} value={v}>{p.label}</option>)}
              </select>
            </Champ>
            <Champ label="Statut" htmlFor="t-statut">
              <select id="t-statut" value={form.statut} onChange={choisirStatut} className="select-neu">
                {STATUTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </Champ>
          </div>

          <Champ label={`Avancement (${parseFloat(form.pourcentage || 0).toFixed(0)} %)`} htmlFor="t-pct">
            <input id="t-pct" type="range" min="0" max="100" value={form.pourcentage} onChange={set("pourcentage")} className="w-full accent-[var(--app-accent)]" />
          </Champ>

          <Champ label="Description" htmlFor="t-desc">
            <textarea id="t-desc" rows={3} value={form.description} onChange={set("description")} placeholder="Facultatif" className="textarea-neu" />
          </Champ>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn btn-soft">Annuler</button>
            <button type="submit" disabled={saving} className="btn btn-primary">
              {saving ? "Enregistrement…" : editTask ? "Enregistrer" : "Créer la tâche"}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
