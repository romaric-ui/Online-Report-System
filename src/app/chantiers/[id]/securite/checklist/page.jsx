'use client';

import { use, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle } from 'lucide-react';
import { Alerte, Champ, EnTetePage, Panneau } from '../../../../components/app/AppKit';
import { Etiquette, NavHse, Pastille, TYPE_CHECKLIST, tonScore } from '../../../../components/chantier/HseKit';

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

const REPONSE_OPTIONS = [
  { value: 'conforme',       label: 'Conforme',     actif: 'bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)] border-[var(--st-ok-fg)]' },
  { value: 'non_conforme',   label: 'Non conforme', actif: 'bg-[var(--st-alerte-bg)] text-[var(--st-alerte-fg)] border-[var(--st-alerte-fg)]' },
  { value: 'non_applicable', label: 'Sans objet',   actif: 'bg-[var(--st-neutre-bg)] text-[var(--st-neutre-fg)] border-[var(--st-neutre-fg)]' },
];

export default function ChecklistPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  const router = useRouter();

  const [typeChecklist, setTypeChecklist] = useState('quotidienne');
  const [responses, setResponses] = useState({});
  const [commentaires, setCommentaires] = useState({});
  const [actionsCorrectives, setActionsCorrectives] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const questions = QUESTIONS_PAR_TYPE[typeChecklist];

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

      router.push(`/chantiers/${id}/securite`);
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
      setSaving(false);
    }
  };

  return (
    <>
      <NavHse id={id} />
      <EnTetePage titre="Nouvelle checklist" description="Répondez à chaque contrôle. Une question sans réponse compte comme « sans objet »." />

      <form onSubmit={handleSubmit} className="space-y-6">
        <Panneau titre="Type de checklist">
          <div role="group" aria-label="Type de checklist" className="flex flex-wrap gap-2">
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
          <p className="mt-3 text-[13px] text-app-faint">Changer de type efface les réponses déjà saisies.</p>
        </Panneau>

        <Panneau
          titre="Contrôles"
          compteur={`${repondues} / ${questions.length}`}
          action={
            <span className="flex items-center gap-2 text-[14px] text-app-muted" aria-live="polite">
              Score
              {score !== null ? <Pastille ton={tonScore(score)}>{score} %</Pastille> : <span className="text-app-faint">—</span>}
            </span>
          }
          corps={false}
        >
          <ol className="divide-y divide-app-border">
            {questions.map((q, i) => {
              const rep = responses[i];
              return (
                <li key={`${typeChecklist}-${i}`} className="px-5 py-4 space-y-3">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="font-data text-[13px] text-app-faint pt-0.5 w-6 shrink-0">{String(i + 1).padStart(2, '0')}</span>
                      <div className="min-w-0">
                        <p id={`q-${i}`} className="text-[15px] font-semibold text-app-text">{q.question}</p>
                        <div className="mt-1"><Etiquette>{q.categorie}</Etiquette></div>
                      </div>
                    </div>
                    <div role="group" aria-labelledby={`q-${i}`} className="flex gap-2 shrink-0 pl-9 lg:pl-0">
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
        </Panneau>

        {error && <Alerte>{error}</Alerte>}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => router.push(`/chantiers/${id}/securite`)} className="btn btn-soft">Annuler</button>
          <button type="submit" disabled={saving} className="btn btn-primary">
            <CheckCircle className="w-4 h-4" aria-hidden="true" />
            {saving ? 'Envoi en cours…' : 'Enregistrer la checklist'}
          </button>
        </div>
      </form>
    </>
  );
}
