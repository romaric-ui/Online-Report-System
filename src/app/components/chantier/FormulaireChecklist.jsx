'use client';
// Formulaire de checklist HSE, affiché dans un Modal (vue d'ensemble Sécurité et liste des checklists).
import { useEffect, useMemo, useState } from 'react';
import { CheckCircle } from 'lucide-react';
import { Alerte, Champ } from '../app/AppKit';
import { Etiquette, Pastille, TYPE_CHECKLIST, tonScore } from './HseKit';

const QUESTIONS_PAR_TYPE = {
  quotidienne: [
    { question: 'EPI portés par tous ?',          categorie: 'EPI' },
    { question: 'Zone de travail sécurisée ?',     categorie: 'Zone' },
    { question: 'Signalisation en place ?',        categorie: 'Zone' },
    { question: 'Extincteurs accessibles ?',       categorie: 'Incendie' },
    { question: 'Trousse de secours complète ?',   categorie: 'Secours' },
    { question: 'Échafaudages vérifiés ?',         categorie: 'Équipement' },
    { question: 'Machines en bon état ?',          categorie: 'Équipement' },
    { question: 'Briefing sécurité effectué ?',    categorie: 'Management' },
  ],
  ouverture: [
    { question: 'Plan de sécurité affiché ?',              categorie: 'Documentation' },
    { question: 'Périmètre de chantier clôturé ?',         categorie: 'Zone' },
    { question: 'Accès secours dégagé ?',                  categorie: 'Secours' },
    { question: 'Installations sanitaires en place ?',     categorie: 'Hygiène' },
    { question: 'Registre des accidents disponible ?',     categorie: 'Documentation' },
    { question: 'Coordonnées urgences affichées ?',        categorie: 'Secours' },
  ],
  specifique: [
    { question: 'Permis de travail signé ?',               categorie: 'Documentation' },
    { question: 'Zone de travail balisée ?',               categorie: 'Zone' },
    { question: 'Habilitations vérifiées ?',               categorie: 'Compétences' },
    { question: 'Risques identifiés et communiqués ?',     categorie: 'Management' },
  ],
  audit: [
    { question: 'Plan de prévention à jour ?',             categorie: 'Documentation' },
    { question: 'Registre sécurité tenu ?',                categorie: 'Documentation' },
    { question: 'Formations à jour pour tous ?',           categorie: 'Compétences' },
    { question: 'Équipements inspectés périodiquement ?',  categorie: 'Équipement' },
    { question: 'Procédures d’urgence connues ?',          categorie: 'Secours' },
    { question: 'Actions correctives passées soldées ?',   categorie: 'Suivi' },
  ],
};

export const REPONSE_OPTIONS = [
  { value: 'conforme',       label: 'Conforme',     ton: 'ok',     actif: 'bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)] border-[var(--st-ok-fg)]' },
  { value: 'non_conforme',   label: 'Non conforme', ton: 'alerte', actif: 'bg-[var(--st-alerte-bg)] text-[var(--st-alerte-fg)] border-[var(--st-alerte-fg)]' },
  { value: 'non_applicable', label: 'Sans objet',   ton: 'neutre', actif: 'bg-[var(--st-neutre-bg)] text-[var(--st-neutre-fg)] border-[var(--st-neutre-fg)]' },
];

/**
 * @param {string} id          identifiant du chantier
 * @param {() => void} onSaved appelé après l'enregistrement complet
 * @param {() => void} onCancel
 * @param {(modifie: boolean) => void} [onModifie] signale une saisie en cours (pour confirmer avant de fermer)
 */
export default function FormulaireChecklist({ id, onSaved, onCancel, onModifie }) {
  const [typeChecklist, setTypeChecklist] = useState('quotidienne');
  const [responses, setResponses] = useState({});
  const [commentaires, setCommentaires] = useState({});
  const [actionsCorrectives, setActionsCorrectives] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const questions = QUESTIONS_PAR_TYPE[typeChecklist];

  useEffect(() => {
    onModifie?.(Object.keys(responses).length > 0);
  }, [responses, onModifie]);

  const changerType = (type) => {
    setTypeChecklist(type);
    setResponses({});
    setCommentaires({});
    setActionsCorrectives({});
  };

  // Score : part des réponses conformes parmi les questions applicables déjà renseignées
  const { score, repondues } = useMemo(() => {
    let applicable = 0;
    let conformes = 0;
    let total = 0;
    questions.forEach((_, i) => {
      const r = responses[i];
      if (!r) return;
      total++;
      if (r !== 'non_applicable') {
        applicable++;
        if (r === 'conforme') conformes++;
      }
    });
    return { score: applicable === 0 ? null : Math.round((conformes / applicable) * 100), repondues: total };
  }, [responses, questions]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');

    try {
      const items = questions.map((q) => ({ question: q.question, categorie: q.categorie }));

      // 1. Créer la checklist
      const resCreate = await fetch(`/api/chantiers/${id}/securite/checklists`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type_checklist: typeChecklist, items }),
      });
      const jCreate = await resCreate.json();
      if (!resCreate.ok || !jCreate.success) throw new Error(jCreate.error?.message || 'Erreur lors de la création');
      const checklistId = jCreate.data.id_checklist;

      // 2. Récupérer les identifiants des questions créées
      const resFetch = await fetch(`/api/chantiers/${id}/securite/checklists/${checklistId}`);
      const jFetch = await resFetch.json();
      if (!resFetch.ok || !jFetch.success) throw new Error(jFetch.error?.message || 'Erreur de lecture');
      const createdItems = jFetch.data.items || [];

      // 3. Envoyer les réponses
      const itemsWithResponses = createdItems.map((item, i) => ({
        id_item:           item.id_item,
        reponse:           responses[i] || 'non_applicable',
        commentaire:       commentaires[i] || '',
        action_corrective: actionsCorrectives[i] || '',
      }));

      const resPut = await fetch(`/api/chantiers/${id}/securite/checklists/${checklistId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: itemsWithResponses }),
      });
      const jPut = await resPut.json();
      if (!resPut.ok || !jPut.success) throw new Error(jPut.error?.message || 'Erreur lors de l’envoi des réponses');

      onModifie?.(false);
      onSaved();
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <p id="cl-type" className="input-neu-label mb-2">Type de checklist</p>
        <div role="group" aria-labelledby="cl-type" className="flex flex-wrap gap-2">
          {Object.entries(TYPE_CHECKLIST).map(([type, label]) => {
            const actif = typeChecklist === type;
            return (
              <button
                key={type}
                type="button"
                aria-pressed={actif}
                onClick={() => changerType(type)}
                className={`h-10 rounded-full border px-4 text-[14px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent ${actif ? 'border-app-accent bg-app-accent text-app-on-accent' : 'border-app-border-strong bg-app-surface text-app-text hover:bg-app-hover'}`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[13px] text-app-faint">Changer de type efface les réponses déjà saisies. Une question sans réponse compte comme « sans objet ».</p>
      </div>

      <div className="rounded-xl border border-app-border">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-app-border bg-app-subtle px-4 py-3 rounded-t-xl">
          <p className="text-[15px] font-semibold text-app-text">
            Contrôles <span className="font-data text-[13px] font-normal text-app-muted">{repondues} / {questions.length}</span>
          </p>
          <span className="flex items-center gap-2 text-[14px] text-app-muted" aria-live="polite">
            Score
            {score !== null ? <Pastille ton={tonScore(score)}>{score} %</Pastille> : <span className="text-app-faint">—</span>}
          </span>
        </div>
        <ol className="divide-y divide-app-border">
          {questions.map((q, i) => {
            const rep = responses[i];
            return (
              <li key={`${typeChecklist}-${i}`} className="px-4 py-4 space-y-3">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="font-data text-[13px] text-app-faint pt-0.5 w-6 shrink-0">{String(i + 1).padStart(2, '0')}</span>
                    <div className="min-w-0">
                      <p id={`q-${i}`} className="text-[15px] font-semibold text-app-text">{q.question}</p>
                      <div className="mt-1"><Etiquette>{q.categorie}</Etiquette></div>
                    </div>
                  </div>
                  <div role="group" aria-labelledby={`q-${i}`} className="flex flex-wrap gap-2 shrink-0 pl-9 md:pl-0">
                    {REPONSE_OPTIONS.map((opt) => {
                      const actif = rep === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={actif}
                          onClick={() => setResponses((prev) => ({ ...prev, [i]: opt.value }))}
                          className={`h-10 rounded-lg border px-3 text-[14px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent ${actif ? opt.actif : 'border-app-border-strong bg-app-surface text-app-muted hover:bg-app-hover hover:text-app-text'}`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {rep && (
                  <div className="grid gap-3 sm:grid-cols-2 pl-9">
                    <Champ label="Commentaire" htmlFor={`com-${i}`}>
                      <textarea id={`com-${i}`} rows={2} value={commentaires[i] || ''}
                        onChange={(e) => setCommentaires((prev) => ({ ...prev, [i]: e.target.value }))}
                        className="textarea-neu" placeholder="Observations" />
                    </Champ>
                    {rep === 'non_conforme' && (
                      <Champ label="Action corrective" htmlFor={`ac-${i}`}>
                        <textarea id={`ac-${i}`} rows={2} value={actionsCorrectives[i] || ''}
                          onChange={(e) => setActionsCorrectives((prev) => ({ ...prev, [i]: e.target.value }))}
                          className="textarea-neu" placeholder="Action à mettre en place" />
                      </Champ>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <Alerte>{error}</Alerte>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className="btn btn-soft">Annuler</button>
        <button type="submit" disabled={saving} className="btn btn-primary">
          <CheckCircle className="w-4 h-4" aria-hidden="true" />
          {saving ? 'Envoi en cours…' : 'Enregistrer la checklist'}
        </button>
      </div>
    </form>
  );
}
