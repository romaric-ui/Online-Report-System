'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { ClipboardList, Plus } from 'lucide-react';
import Modal from '../../../../components/Modal';
import { Alerte, Chargement, EnTetePage, EtatVide, useDroits, useFenetreSaisie } from '../../../../components/app/AppKit';
import { BadgeDef, Etiquette, NavHse, Pastille, STATUT_CHECKLIST, TYPE_CHECKLIST, tonScore } from '../../../../components/chantier/HseKit';
import FormulaireChecklist, { REPONSE_OPTIONS } from '../../../../components/chantier/FormulaireChecklist';

const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const REPONSES = Object.fromEntries(REPONSE_OPTIONS.map((o) => [o.value, o]));

export default function ChecklistsPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  const gerer = useDroits()('gererChantier');

  const [checklists, setChecklists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const fenetre = useFenetreSaisie('Abandonner la checklist en cours ?');

  // Détail d'une checklist (réponses), chargé à l'ouverture
  const [detail, setDetail] = useState(null);
  const [detailError, setDetailError] = useState('');

  const fetchChecklists = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/chantiers/${id}/securite/checklists?limit=200`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger les checklists');
      setChecklists(json.data || []);
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchChecklists(); }, [fetchChecklists]);

  const ouvrirDetail = async (c) => {
    setDetail({ checklist: c, items: null });
    setDetailError('');
    try {
      const res = await fetch(`/api/chantiers/${id}/securite/checklists/${c.id_checklist}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger les réponses');
      setDetail({ checklist: c, items: json.data.items || [] });
    } catch (err) {
      setDetailError(err.message || 'Erreur inattendue');
    }
  };

  const boutonNouvelle = gerer && (
    <button type="button" onClick={fenetre.ouvrir} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Nouvelle checklist</button>
  );

  return (
    <>
      <NavHse id={id} />
      <EnTetePage
        titre="Checklists de sécurité"
        description={`${checklists.length} checklist${checklists.length > 1 ? 's' : ''} remplie${checklists.length > 1 ? 's' : ''} sur ce chantier`}
        actions={boutonNouvelle}
      />

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement des checklists…" />
      ) : checklists.length === 0 ? (
        <EtatVide icone={ClipboardList} titre="Aucune checklist remplie" texte="Contrôlez les EPI, la zone de travail et le matériel avant de démarrer : le score de conformité se calcule automatiquement."
          action={boutonNouvelle} />
      ) : (
        <ul className="rounded-xl border border-app-border bg-app-surface divide-y divide-app-border">
          {checklists.map((c) => {
            const score = c.score !== null && c.score !== undefined ? parseFloat(c.score) : null;
            return (
              <li key={c.id_checklist} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-app-text">Checklist {(TYPE_CHECKLIST[c.type_checklist] || c.type_checklist || '').toLowerCase()}</p>
                  <p className="font-data text-[13px] text-app-muted">{fmtDate(c.date_checklist)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  {score !== null && <Pastille ton={tonScore(score)}>{score.toFixed(0)} %</Pastille>}
                  <BadgeDef def={STATUT_CHECKLIST} valeur={c.statut} />
                  <button type="button" onClick={() => ouvrirDetail(c)} className="btn btn-soft">Voir les réponses</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal isOpen={fenetre.ouvert} onClose={fenetre.fermer} title="Nouvelle checklist" size="xl">
        <FormulaireChecklist id={id} onModifie={fenetre.onModifie} onCancel={fenetre.fermer}
          onSaved={() => { fenetre.terminer(); fetchChecklists(); }} />
      </Modal>

      <Modal
        isOpen={!!detail}
        onClose={() => setDetail(null)}
        title={detail ? `Checklist ${(TYPE_CHECKLIST[detail.checklist.type_checklist] || '').toLowerCase()} du ${fmtDate(detail.checklist.date_checklist)}` : ''}
        size="lg"
      >
        {detailError ? (
          <Alerte>{detailError}</Alerte>
        ) : !detail?.items ? (
          <Chargement texte="Chargement des réponses…" />
        ) : (
          <ol className="divide-y divide-app-border rounded-xl border border-app-border">
            {detail.items.map((item, i) => {
              const rep = REPONSES[item.reponse];
              return (
                <li key={item.id_item} className="px-4 py-3 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="font-data text-[13px] text-app-faint pt-0.5 w-6 shrink-0">{String(i + 1).padStart(2, '0')}</span>
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold text-app-text">{item.question}</p>
                        {item.categorie && <div className="mt-1"><Etiquette>{item.categorie}</Etiquette></div>}
                      </div>
                    </div>
                    {rep ? <Pastille ton={rep.ton}>{rep.label}</Pastille> : <span className="text-[14px] text-app-faint">Sans réponse</span>}
                  </div>
                  {(item.commentaire || item.action_corrective) && (
                    <dl className="pl-9 space-y-1 text-[14px]">
                      {item.commentaire && <div><dt className="inline font-semibold text-app-muted">Commentaire : </dt><dd className="inline text-app-text">{item.commentaire}</dd></div>}
                      {item.action_corrective && <div><dt className="inline font-semibold text-app-muted">Action corrective : </dt><dd className="inline text-app-text">{item.action_corrective}</dd></div>}
                    </dl>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </Modal>
    </>
  );
}
