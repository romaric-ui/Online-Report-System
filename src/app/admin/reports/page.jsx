'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, FileText, Clock, CheckCircle, XCircle, Eye } from 'lucide-react';
import Modal from '../../components/Modal';
import { Alerte, Champ, Chargement, EnTetePage, EtatVide, GrilleKpi, Kpi, Panneau, Pastille } from '../../components/app/AppKit';
import { fmtDate, fmtDateHeure, Info, Pagination, STATUT_RAPPORT, statutRapport } from '../../components/admin/AdminKit';
import { rafraichirCompteursAdmin } from '../../components/admin/AdminLayout';

const PAR_PAGE = 10;
const enAttente = (r) => !r.statut || r.statut === 'en_attente';
const createur = (r) => `${r.createur_prenom || ''} ${r.createur_nom || ''}`.trim() || '—';

function Texte({ titre, children }) {
  if (!children) return null;
  return (
    <div>
      <h3 className="font-data text-[12px] uppercase tracking-[0.08em] text-app-faint">{titre}</h3>
      <p className="mt-1 text-[15px] text-app-text whitespace-pre-wrap break-words">{children}</p>
    </div>
  );
}

export default function AdminReportsPage() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [succes, setSucces] = useState('');
  const [search, setSearch] = useState('');
  const [statut, setStatut] = useState('');
  const [page, setPage] = useState(1);

  const [fiche, setFiche] = useState(null);
  const [decision, setDecision] = useState(null); // { report, type: 'valide' | 'rejete' }
  const [commentaire, setCommentaire] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [decisionErreur, setDecisionErreur] = useState('');

  const charger = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/admin/reports');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger les rapports');
      setReports(json.data?.reports || []);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { charger(); }, [charger]);

  const filtres = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) =>
      (!q || [r.nom_chantier, r.numero_rapport, r.numero_affaire, r.createur_nom, r.createur_prenom]
        .some((v) => (v || '').toLowerCase().includes(q)))
      && (!statut || (r.statut || 'en_attente') === statut));
  }, [reports, search, statut]);

  useEffect(() => { setPage(1); }, [search, statut]);

  const totalPages = Math.max(1, Math.ceil(filtres.length / PAR_PAGE));
  const pageCourante = Math.min(page, totalPages);
  const visibles = filtres.slice((pageCourante - 1) * PAR_PAGE, pageCourante * PAR_PAGE);

  const kpi = {
    total: reports.length,
    attente: reports.filter(enAttente).length,
    valides: reports.filter((r) => r.statut === 'valide').length,
    rejetes: reports.filter((r) => r.statut === 'rejete').length,
  };

  const ouvrirDecision = (report, type) => {
    setFiche(null);
    setSucces('');
    setCommentaire('');
    setDecisionErreur('');
    setDecision({ report, type });
  };

  const fermerDecision = () => { if (!enCours) setDecision(null); };

  const confirmerDecision = async (e) => {
    e.preventDefault();
    if (decision.type === 'rejete' && !commentaire.trim()) {
      setDecisionErreur('Indiquez la raison du rejet : elle est envoyée à l’auteur du rapport.');
      return;
    }
    setEnCours(true);
    setDecisionErreur('');
    try {
      const res = await fetch('/api/admin/reports', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_rapport: decision.report.id_rapport, statut: decision.type, commentaire_admin: commentaire.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Le rapport n’a pas pu être traité.');
      const verbe = decision.type === 'valide' ? 'validé' : 'rejeté';
      setSucces(json.data?.emailSent
        ? `Rapport ${verbe}. Son auteur a été prévenu par email.`
        : `Rapport ${verbe}. L’email de notification n’a pas pu être envoyé.`);
      setDecision(null);
      await charger();
      rafraichirCompteursAdmin();
    } catch (err) {
      setDecisionErreur(err.message || 'Erreur inattendue');
    } finally {
      setEnCours(false);
    }
  };

  const boutonsDecision = (r) => enAttente(r) && (
    <>
      <button type="button" onClick={() => ouvrirDecision(r, 'rejete')} className="btn btn-soft">
        <XCircle className="w-4 h-4" aria-hidden="true" /> Rejeter
      </button>
      <button type="button" onClick={() => ouvrirDecision(r, 'valide')} className="btn btn-primary">
        <CheckCircle className="w-4 h-4" aria-hidden="true" /> Valider
      </button>
    </>
  );

  return (
    <>
      <EnTetePage niveau="h1" titre="Rapports" description="Validez ou rejetez les rapports soumis : leur auteur est prévenu par email." />

      {error && <div className="mb-6"><Alerte action={<button type="button" onClick={charger} className="btn btn-soft">Réessayer</button>}>{error}</Alerte></div>}
      {succes && <div className="mb-6"><Alerte ton="succes">{succes}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement des rapports…" />
      ) : (
        <>
          <GrilleKpi>
            <Kpi icone={FileText} label="Rapports" valeur={kpi.total} />
            <Kpi icone={Clock} label="En attente" valeur={kpi.attente} ton={kpi.attente > 0 ? 'accent' : 'neutre'} />
            <Kpi icone={CheckCircle} label="Validés" valeur={kpi.valides} ton="ok" />
            <Kpi icone={XCircle} label="Rejetés" valeur={kpi.rejetes} ton={kpi.rejetes > 0 ? 'alerte' : 'neutre'} />
          </GrilleKpi>

          <div className="flex flex-col sm:flex-row gap-3 mb-6">
            <div className="relative flex-1">
              <label htmlFor="adm-r-search" className="sr-only">Rechercher un rapport</label>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-faint" aria-hidden="true" />
              <input id="adm-r-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Chantier, numéro ou auteur" className="input-neu pl-10" />
            </div>
            <div className="sm:w-56">
              <label htmlFor="adm-r-statut" className="sr-only">Filtrer par statut</label>
              <select id="adm-r-statut" value={statut} onChange={(e) => setStatut(e.target.value)} className="select-neu">
                <option value="">Tous les statuts</option>
                {Object.entries(STATUT_RAPPORT).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
              </select>
            </div>
          </div>

          {filtres.length === 0 ? (
            search || statut ? (
              <EtatVide icone={Search} titre="Aucun rapport trouvé" texte="Modifiez la recherche ou le filtre de statut."
                action={<button type="button" onClick={() => { setSearch(''); setStatut(''); }} className="btn btn-soft">Effacer les filtres</button>} />
            ) : (
              <EtatVide icone={FileText} titre="Aucun rapport" texte="Les rapports créés par les utilisateurs apparaîtront ici." />
            )
          ) : (
            <Panneau titre="Rapports" compteur={filtres.length} corps={false}>
              <ul className="divide-y divide-app-border">
                {visibles.map((r) => {
                  const st = statutRapport(r.statut);
                  return (
                    <li key={r.id_rapport} className="flex flex-col lg:flex-row lg:items-center gap-3 px-5 py-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[16px] font-semibold text-app-text truncate">{r.nom_chantier || 'Chantier sans nom'}</p>
                          <Pastille ton={st.ton}>{st.label}</Pastille>
                        </div>
                        <p className="mt-0.5 text-[14px] text-app-muted">
                          <span className="font-data">{r.numero_rapport || 'Sans numéro'}</span> · {createur(r)} · {fmtDate(r.date_creation)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <button type="button" onClick={() => setFiche(r)} className="btn btn-soft">
                          <Eye className="w-4 h-4" aria-hidden="true" /> Voir
                        </button>
                        {boutonsDecision(r)}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <Pagination page={pageCourante} total={totalPages} onChange={setPage} libelle="Pages des rapports" />
            </Panneau>
          )}
        </>
      )}

      {/* Détail d'un rapport */}
      <Modal isOpen={!!fiche} onClose={() => setFiche(null)} title={fiche ? `Rapport ${fiche.numero_rapport || ''}`.trim() : ''} size="lg">
        {fiche && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-lg font-semibold text-app-text">{fiche.nom_chantier || 'Chantier sans nom'}</p>
              <Pastille ton={statutRapport(fiche.statut).ton}>{statutRapport(fiche.statut).label}</Pastille>
            </div>
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <Info label="Auteur">{createur(fiche)}</Info>
              <Info label="Email"><span className="font-data text-[14px]">{fiche.createur_email}</span></Info>
              <Info label="Créé le">{fmtDate(fiche.date_creation)}</Info>
              <Info label="N° d’affaire">{fiche.numero_affaire}</Info>
              <Info label="Date de visite">{fiche.date_visite ? fmtDate(fiche.date_visite) : null}</Info>
              <Info label="Phase">{fiche.phase}</Info>
              <Info label="Adresse">{fiche.adresse_chantier}</Info>
            </dl>
            <Texte titre="Objectifs et limites">{fiche.objectifs_limites}</Texte>
            <Texte titre="Déroulement">{fiche.deroulement}</Texte>
            <Texte titre="Conclusion">{fiche.conclusion}</Texte>
            {!enAttente(fiche) && (
              <div className="rounded-lg border border-app-border bg-app-subtle p-4 space-y-1">
                <p className="text-[14px] text-app-muted">
                  {fiche.statut === 'valide' ? 'Validé' : 'Rejeté'}
                  {fiche.validateur_prenom || fiche.validateur_nom ? ` par ${fiche.validateur_prenom || ''} ${fiche.validateur_nom || ''}`.trimEnd() : ''}
                  {fiche.date_validation ? ` le ${fmtDateHeure(fiche.date_validation)}` : ''}
                </p>
                {fiche.commentaire_admin && <p className="text-[15px] text-app-text whitespace-pre-wrap">{fiche.commentaire_admin}</p>}
              </div>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2">
              <button type="button" onClick={() => setFiche(null)} className="btn btn-soft">Fermer</button>
              {boutonsDecision(fiche)}
            </div>
          </div>
        )}
      </Modal>

      {/* Validation ou rejet */}
      <Modal isOpen={!!decision} onClose={fermerDecision} title={decision?.type === 'valide' ? 'Valider le rapport' : 'Rejeter le rapport'} size="md">
        {decision && (
          <form onSubmit={confirmerDecision} noValidate className="space-y-4">
            <Alerte>{decisionErreur}</Alerte>
            <p className="text-[15px] text-app-muted">
              <strong className="text-app-text">{decision.report.nom_chantier || 'Chantier sans nom'}</strong>
              {' · '}<span className="font-data">{decision.report.numero_rapport || 'Sans numéro'}</span>{' · '}{createur(decision.report)}
            </p>
            <Champ label={decision.type === 'rejete' ? 'Raison du rejet *' : 'Commentaire (facultatif)'} htmlFor="adm-r-commentaire"
              aide="Ce texte figure dans l’email envoyé à l’auteur.">
              <textarea id="adm-r-commentaire" rows={4} value={commentaire} onChange={(e) => { setCommentaire(e.target.value); setDecisionErreur(''); }}
                maxLength={2000} className="textarea-neu" autoFocus />
            </Champ>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2">
              <button type="button" onClick={fermerDecision} disabled={enCours} className="btn btn-soft">Annuler</button>
              <button type="submit" disabled={enCours} className={decision.type === 'valide' ? 'btn btn-primary' : 'btn btn-danger'}>
                {enCours ? 'Traitement…' : decision.type === 'valide' ? 'Valider le rapport' : 'Rejeter le rapport'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
