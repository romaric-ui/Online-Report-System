'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  FileText, Plus, Eye, Edit2, Trash2, Calendar, Clock, Building, Search, User,
  ChevronLeft, ChevronRight, CheckCircle, XCircle, Lock, Zap,
} from 'lucide-react';
import AppLayout from '../components/AppLayout';
import Modal from '../components/Modal';
import FenetreAbonnement from '../components/app/FenetreAbonnement';
import { Alerte, Chargement, EnTetePage, EtatVide, GrilleKpi, Kpi, Pastille, useDroits } from '../components/app/AppKit';
import {
  statutRapport, nomPersonne, BoutonsDecision, FenetreDecision, envoyerDecision,
} from '../components/rapports/RapportsKit';

// Rapports d'inspection. Compte particulier : ses rapports, sans validation.
// Membre d'une entreprise : rapports des chantiers qu'il voit (chef : les siens), validés par un chef
// affecté ou l'admin, jamais par leur auteur.

const AVANTAGES_PRO = [
  'Rapports d’inspection illimités',
  'Personnalisation complète (logo, couleurs)',
  'Modèles de rapports professionnels',
  'Export PDF haute qualité',
  'Historique complet',
  'Assistance prioritaire',
];

const PAR_PAGE = 6;
const dateFr = (d) => (d ? new Date(d).toLocaleDateString('fr-FR') : '—');

export default function UserDashboard() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const peut = useDroits();

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [succes, setSucces] = useState('');
  const [limiteInfo, setLimiteInfo] = useState(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('date_desc');

  const [selectedReport, setSelectedReport] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [decision, setDecision] = useState(null); // { rapport, type }

  const userId = Number(session?.user?.id);
  const membre = Boolean(session?.user?.entrepriseId);

  const fetchReports = useCallback(async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/reports');
      const json = await response.json().catch(() => ({}));
      if (!response.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors du chargement des rapports');
      setReports(Array.isArray(json.data) ? json.data : []);
    } catch (err) {
      setError(err.message || 'Erreur lors du chargement des rapports');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (status === 'unauthenticated') { router.push('/'); return; }
    if (status !== 'authenticated') return;
    if (session?.user?.role === 'admin') { router.push('/admin/dashboard'); return; }
    // Membre sans rapports (ni rédaction ni validation) : ses projets
    if (session?.user?.entrepriseId && !peut('redigerRapport')) { router.replace('/dashboard-projet'); return; }
    fetchReports();
    if (!session?.user?.entrepriseId) {
      fetch('/api/reports/check-limite')
        .then((r) => r.json())
        .then((json) => { if (json.success) setLimiteInfo(json.data); })
        .catch(() => {});
    }
  }, [status, router, session, peut, fetchReports]);

  const filteredReports = useMemo(() => {
    const terme = searchTerm.toLowerCase();
    const filtered = reports.filter((r) => (
      (!terme || [r.nom_chantier, r.chantier_nom, r.numero_affaire, r.numero_rapport]
        .some((v) => v?.toLowerCase().includes(terme)))
      && (statusFilter === 'all' || r.statut === statusFilter)
    ));
    const nomDe = (r) => r.chantier_nom || r.nom_chantier || '';
    switch (sortBy) {
      case 'date_asc': filtered.sort((a, b) => new Date(a.date_creation) - new Date(b.date_creation)); break;
      case 'name_asc': filtered.sort((a, b) => nomDe(a).localeCompare(nomDe(b))); break;
      case 'name_desc': filtered.sort((a, b) => nomDe(b).localeCompare(nomDe(a))); break;
      default: filtered.sort((a, b) => new Date(b.date_creation) - new Date(a.date_creation));
    }
    return filtered;
  }, [reports, searchTerm, statusFilter, sortBy]);

  useEffect(() => { setCurrentPage(1); }, [searchTerm, statusFilter, sortBy]);

  const handleNouveauRapport = () => {
    if (limiteInfo?.limite_atteinte) { setShowPaywall(true); return; }
    router.push('/reports/new');
  };

  const totalPages = Math.ceil(filteredReports.length / PAR_PAGE);
  const currentReports = filteredReports.slice((currentPage - 1) * PAR_PAGE, currentPage * PAR_PAGE);

  const stats = {
    total: reports.length,
    enAttente: reports.filter((r) => r.statut === 'en_attente').length,
    valides: reports.filter((r) => r.statut === 'valide').length,
    rejetes: reports.filter((r) => r.statut === 'rejete').length,
  };

  // Mêmes règles que l'API : l'auteur modifie et supprime tant que le rapport n'est pas validé
  const estAuteur = (r) => Number(r.id_utilisateur) === userId;
  const modifiable = (r) => estAuteur(r) && r.statut !== 'valide';
  const decidable = (r) => membre && peut('validerRapport') && !estAuteur(r) && r.statut === 'en_attente' && r.id_chantier;

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      const response = await fetch(`/api/reports/${selectedReport.id_rapport}`, { method: 'DELETE' });
      const json = await response.json().catch(() => ({}));
      if (!response.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de la suppression du rapport');
      setSucces('Rapport supprimé.'); setError('');
      await fetchReports();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleting(false);
      setSelectedReport(null);
    }
  };

  const decider = async (commentaire) => {
    const message = await envoyerDecision(`/api/reports/${decision.rapport.id_rapport}/decision`, 'POST', decision.type, commentaire);
    setError(''); setSucces(message);
    setDecision(null);
    await fetchReports();
  };

  const filtre = searchTerm || statusFilter !== 'all';
  const limiteAtteinte = !!limiteInfo?.limite_atteinte;
  const boutonNouveau = (
    <button type="button" onClick={handleNouveauRapport} className={limiteAtteinte ? 'btn btn-soft' : 'btn btn-primary'}>
      {limiteAtteinte ? <Lock className="w-4 h-4" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
      {limiteAtteinte ? 'Limite atteinte' : 'Nouveau rapport'}
    </button>
  );

  if (loading || status === 'loading') {
    return (
      <AppLayout>
        <Chargement texte="Chargement des rapports…" />
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <EnTetePage
        niveau="h1"
        titre={membre ? 'Rapports d’inspection' : 'Mes rapports'}
        description={membre
          ? 'Rapports d’inspection de vos chantiers, validés par un chef de chantier affecté ou l’administrateur.'
          : 'Vos rapports de visite de chantier, à consulter, modifier ou exporter.'}
        actions={boutonNouveau}
      />

      {/* Bannière limite gratuite */}
      {limiteInfo && !limiteInfo.is_abonne && (
        <div className={`rounded-xl border p-4 mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ${limiteAtteinte ? 'border-app-danger bg-app-danger-soft' : 'border-app-border bg-app-accent-soft'}`}>
          <div className="flex items-start gap-3">
            {limiteAtteinte
              ? <Lock className="w-5 h-5 mt-0.5 text-app-danger shrink-0" aria-hidden="true" />
              : <Zap className="w-5 h-5 mt-0.5 text-app-accent-text shrink-0" aria-hidden="true" />}
            <div>
              <p className="font-semibold text-app-text">
                {limiteAtteinte
                  ? 'Limite gratuite atteinte'
                  : `Plan gratuit : ${Math.max(0, 1 - (limiteInfo.nb_rapports || 0))} rapport restant`}
              </p>
              <p className="text-[15px] text-app-muted">
                {limiteAtteinte
                  ? 'Vous avez utilisé votre rapport gratuit. Passez au plan Pro pour créer des rapports sans limite.'
                  : 'Passez au plan Pro pour des rapports illimités et des fonctionnalités avancées.'}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => setShowPaywall(true)} className="btn btn-primary shrink-0">
            Passer au plan Pro
          </button>
        </div>
      )}

      {membre && (
        <GrilleKpi>
          <Kpi label="Rapports" valeur={stats.total} icone={FileText} />
          <Kpi label="En attente" valeur={stats.enAttente} icone={Clock} ton={stats.enAttente ? 'accent' : 'neutre'} />
          <Kpi label="Validés" valeur={stats.valides} icone={CheckCircle} ton={stats.valides ? 'ok' : 'neutre'} />
          <Kpi label="Rejetés" valeur={stats.rejetes} icone={XCircle} ton={stats.rejetes ? 'alerte' : 'neutre'} />
        </GrilleKpi>
      )}

      <div className="flex flex-col md:flex-row gap-3 mb-3">
        <div className="relative flex-1">
          <label htmlFor="rap-search" className="sr-only">Rechercher un rapport</label>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-faint" aria-hidden="true" />
          <input
            id="rap-search"
            type="search"
            placeholder="Chantier, n° d’affaire ou n° de rapport"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="input-neu pl-10"
          />
        </div>
        {membre && (
          <div className="md:w-52">
            <label htmlFor="rap-statut" className="sr-only">Filtrer par statut</label>
            <select id="rap-statut" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="select-neu">
              <option value="all">Tous les statuts</option>
              <option value="en_attente">En attente</option>
              <option value="valide">Validés</option>
              <option value="rejete">Rejetés</option>
            </select>
          </div>
        )}
        <div className="md:w-48">
          <label htmlFor="rap-tri" className="sr-only">Trier</label>
          <select id="rap-tri" value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="select-neu">
            <option value="date_desc">Plus récents</option>
            <option value="date_asc">Plus anciens</option>
            <option value="name_asc">Nom A-Z</option>
            <option value="name_desc">Nom Z-A</option>
          </select>
        </div>
      </div>
      <p className="mb-6 text-[15px] text-app-muted" aria-live="polite">
        <span className="font-data font-semibold text-app-text">{filteredReports.length}</span> rapport{filteredReports.length > 1 ? 's' : ''} trouvé{filteredReports.length > 1 ? 's' : ''}
      </p>

      {(error || succes) && (
        <div className="mb-5">
          {error ? <Alerte>{error}</Alerte> : <Alerte ton="succes">{succes}</Alerte>}
        </div>
      )}

      {currentReports.length === 0 ? (
        filtre ? (
          <EtatVide icone={Search} titre="Aucun rapport trouvé" texte="Modifiez la recherche ou le filtre de statut."
            action={<button type="button" onClick={() => { setSearchTerm(''); setStatusFilter('all'); }} className="btn btn-soft">Effacer les filtres</button>} />
        ) : (
          <EtatVide icone={FileText} titre="Aucun rapport" texte="Commencez par créer votre premier rapport de visite."
            action={!limiteAtteinte && boutonNouveau} />
        )
      ) : (
        <>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 mb-6">
            {currentReports.map((report) => {
              const st = report.statut ? statutRapport(report.statut) : null;
              return (
                <li key={report.id_rapport} className="flex flex-col rounded-xl bg-app-surface border border-app-border p-5">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span aria-hidden="true" className="w-11 h-11 shrink-0 rounded-lg border border-app-border bg-app-subtle flex items-center justify-center">
                        <FileText className="w-5 h-5 text-app-faint" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-[17px] font-semibold leading-tight text-app-text truncate">
                          {report.chantier_nom || report.nom_chantier || 'Sans nom'}
                        </h2>
                        <p className="font-data text-[13px] text-app-muted">N° {report.numero_rapport}</p>
                      </div>
                    </div>
                    {st && <Pastille ton={st.ton}>{st.court}</Pastille>}
                  </div>

                  <ul className="space-y-1.5 mb-4 text-[15px] text-app-muted">
                    <li className="flex items-center gap-2 min-w-0">
                      <Building className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                      <span className="truncate">{report.adresse_chantier || 'Adresse non renseignée'}</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                      Visite du {dateFr(report.date_visite)}
                    </li>
                    {membre ? (
                      <li className="flex items-center gap-2 min-w-0">
                        <User className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          {estAuteur(report) ? 'Vous' : nomPersonne(report.auteur_prenom, report.auteur_nom)} · {dateFr(report.date_creation)}
                        </span>
                      </li>
                    ) : (
                      <li className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                        Créé le {dateFr(report.date_creation)}
                      </li>
                    )}
                  </ul>

                  {report.statut === 'rejete' && report.commentaire_admin && (
                    <p className="mb-4 text-[15px] text-app-danger line-clamp-2">Motif : {report.commentaire_admin}</p>
                  )}

                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-4 border-t border-app-border">
                    <Link href={`/reports/${report.id_rapport}`} className="btn btn-soft flex-1">
                      <Eye className="w-4 h-4" aria-hidden="true" />Voir
                    </Link>
                    {modifiable(report) && (
                      <Link href={`/reports/${report.id_rapport}/modifier`} className="btn btn-soft flex-1">
                        <Edit2 className="w-4 h-4" aria-hidden="true" />Modifier
                      </Link>
                    )}
                    {modifiable(report) && (
                      <button
                        type="button"
                        onClick={() => setSelectedReport(report)}
                        aria-label={`Supprimer le rapport ${report.numero_rapport || ''}`}
                        className="w-10 h-10 shrink-0 rounded-lg flex items-center justify-center text-app-danger hover:bg-app-danger-soft transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                    {decidable(report) && (
                      <div className="w-full flex gap-2 [&>button]:flex-1">
                        <BoutonsDecision onDecider={(type) => setDecision({ rapport: report, type })} />
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {totalPages > 1 && (
            <nav aria-label="Pagination des rapports" className="flex items-center justify-between gap-3">
              <button type="button" onClick={() => setCurrentPage(currentPage - 1)} disabled={currentPage === 1}
                className="btn btn-soft disabled:opacity-50 disabled:cursor-not-allowed">
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />Précédent
              </button>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {[...Array(totalPages)].map((_, index) => {
                  const page = index + 1;
                  const active = currentPage === page;
                  return (
                    <button key={page} type="button" onClick={() => setCurrentPage(page)} aria-current={active ? 'page' : undefined}
                      className={`w-10 h-10 rounded-lg font-data text-[15px] font-semibold border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent ${active ? 'bg-app-accent border-app-accent text-app-on-accent' : 'bg-app-surface border-app-border text-app-text hover:bg-app-hover'}`}>
                      {page}
                    </button>
                  );
                })}
              </div>
              <button type="button" onClick={() => setCurrentPage(currentPage + 1)} disabled={currentPage === totalPages}
                className="btn btn-soft disabled:opacity-50 disabled:cursor-not-allowed">
                Suivant<ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </nav>
          )}
        </>
      )}

      <FenetreAbonnement
        isOpen={showPaywall}
        onClose={() => setShowPaywall(false)}
        intro="Débloquez des rapports illimités et toutes les fonctionnalités avancées."
        avantages={AVANTAGES_PRO}
      />

      <FenetreDecision
        type={decision?.type}
        resume={decision && `N° ${decision.rapport.numero_rapport} · ${decision.rapport.chantier_nom || decision.rapport.nom_chantier} · rédigé par ${nomPersonne(decision.rapport.auteur_prenom, decision.rapport.auteur_nom)}`}
        onFermer={() => setDecision(null)}
        onConfirmer={decider}
      />

      <Modal isOpen={!!selectedReport} onClose={() => !deleting && setSelectedReport(null)} title="Supprimer le rapport" size="sm">
        <p className="text-[15px] text-app-text">
          Le rapport <strong className="font-semibold">N° {selectedReport?.numero_rapport}</strong> sera supprimé définitivement.
        </p>
        <div className="flex justify-end gap-3 mt-6">
          <button type="button" onClick={() => setSelectedReport(null)} disabled={deleting} className="btn btn-soft">Annuler</button>
          <button type="button" onClick={confirmDelete} disabled={deleting} className="btn btn-danger">{deleting ? 'Suppression…' : 'Supprimer'}</button>
        </div>
      </Modal>
    </AppLayout>
  );
}
