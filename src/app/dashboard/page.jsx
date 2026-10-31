'use client';
import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import {
  FileText, Plus, Eye, Edit2, Trash2, Calendar, Clock, Building, Search,
  ChevronLeft, ChevronRight, CheckCircle, XCircle, Lock, Zap,
} from 'lucide-react';
import AppLayout from '../components/AppLayout';
import Modal from '../components/Modal';
import FenetreAbonnement from '../components/app/FenetreAbonnement';
import { Alerte, Chargement, EnTetePage, EtatVide, GrilleKpi, Kpi, Pastille } from '../components/app/AppKit';

const STATUT_RAPPORT = {
  valide:     { label: 'Validé',     ton: 'ok' },
  en_attente: { label: 'En attente', ton: 'attente' },
  rejete:     { label: 'Rejeté',     ton: 'alerte' },
};

const AVANTAGES_PRO = [
  'Rapports d’inspection illimités',
  'Personnalisation complète (logo, couleurs)',
  'Modèles de rapports professionnels',
  'Export PDF haute qualité',
  'Historique complet',
  'Assistance prioritaire',
];

const dateFr = (d) => (d ? new Date(d).toLocaleDateString('fr-FR') : '—');

export default function UserDashboard() {
  const { data: session, status } = useSession();
  const router = useRouter();

  const [reports, setReports] = useState([]);
  const [filteredReports, setFilteredReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [limiteInfo, setLimiteInfo] = useState(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [reportsPerPage] = useState(6);

  // Recherche et filtres
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('date_desc');

  // Modales
  const [selectedReport, setSelectedReport] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/');
    }
    if (status === 'authenticated') {
      if (session?.user?.role === 'admin') {
        router.push('/admin/dashboard');
        return;
      }
      if (session?.user?.roleEntreprise === 1) {
        router.push('/dashboard-projet');
        return;
      }
      fetchReports();
      if (!session?.user?.entrepriseId) {
        fetchLimite();
      }
    }
  }, [status, router, session]);

  useEffect(() => {
    let filtered = [...reports];
    if (searchTerm) {
      filtered = filtered.filter(report =>
        report.nom_chantier?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        report.numero_affaire?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        report.numero_rapport?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }
    if (statusFilter !== 'all') {
      filtered = filtered.filter(report => report.statut === statusFilter);
    }
    switch (sortBy) {
      case 'date_desc': filtered.sort((a, b) => new Date(b.date_creation) - new Date(a.date_creation)); break;
      case 'date_asc': filtered.sort((a, b) => new Date(a.date_creation) - new Date(b.date_creation)); break;
      case 'name_asc': filtered.sort((a, b) => (a.nom_chantier || '').localeCompare(b.nom_chantier || '')); break;
      case 'name_desc': filtered.sort((a, b) => (b.nom_chantier || '').localeCompare(a.nom_chantier || '')); break;
    }
    setFilteredReports(filtered);
    setCurrentPage(1);
  }, [reports, searchTerm, statusFilter, sortBy]);

  const fetchReports = async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/reports');
      if (!response.ok) throw new Error('Erreur lors du chargement');
      const data = await response.json();
      setReports(data.reports || []);
    } catch (err) {
      setError('Erreur lors du chargement des rapports');
    } finally {
      setLoading(false);
    }
  };

  const fetchLimite = async () => {
    try {
      const res = await fetch('/api/reports/check-limite');
      const json = await res.json();
      if (json.success) setLimiteInfo(json.data);
    } catch {}
  };

  const handleNouveauRapport = () => {
    if (limiteInfo?.limite_atteinte) {
      setShowPaywall(true);
      return;
    }
    router.push('/reports/new');
  };

  // Pagination
  const indexOfLastReport = currentPage * reportsPerPage;
  const indexOfFirstReport = indexOfLastReport - reportsPerPage;
  const currentReports = filteredReports.slice(indexOfFirstReport, indexOfLastReport);
  const totalPages = Math.ceil(filteredReports.length / reportsPerPage);

  const stats = {
    total: reports.length,
    enAttente: reports.filter(r => r.statut === 'en_attente').length,
    valides: reports.filter(r => r.statut === 'valide').length,
    rejetes: reports.filter(r => r.statut === 'rejete').length,
  };

  const handleView = (report) => router.push(`/?view=${report.id_rapport}`);
  const handleEdit = (report) => router.push(`/?edit=${report.id_rapport}`);

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      const response = await fetch(`/api/reports/${selectedReport.id_rapport}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Erreur suppression');
      await fetchReports();
      setSelectedReport(null);
    } catch (err) {
      setError('Erreur lors de la suppression du rapport');
      setSelectedReport(null);
    } finally {
      setDeleting(false);
    }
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
        titre="Mes rapports"
        description="Vos rapports de visite de chantier, à consulter, modifier ou exporter."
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

      <GrilleKpi>
        <Kpi label="Rapports" valeur={stats.total} icone={FileText} />
        <Kpi label="En attente" valeur={stats.enAttente} icone={Clock} ton={stats.enAttente ? 'accent' : 'neutre'} />
        <Kpi label="Validés" valeur={stats.valides} icone={CheckCircle} ton={stats.valides ? 'ok' : 'neutre'} />
        <Kpi label="Rejetés" valeur={stats.rejetes} icone={XCircle} ton={stats.rejetes ? 'alerte' : 'neutre'} />
      </GrilleKpi>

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
        <div className="md:w-52">
          <label htmlFor="rap-statut" className="sr-only">Filtrer par statut</label>
          <select id="rap-statut" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="select-neu">
            <option value="all">Tous les statuts</option>
            <option value="en_attente">En attente</option>
            <option value="valide">Validés</option>
            <option value="rejete">Rejetés</option>
          </select>
        </div>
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

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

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
              const st = STATUT_RAPPORT[report.statut] || { label: 'Brouillon', ton: 'neutre' };
              return (
                <li key={report.id_rapport ?? report.id} className="flex flex-col rounded-xl bg-app-surface border border-app-border p-5">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span aria-hidden="true" className="w-11 h-11 shrink-0 rounded-lg border border-app-border bg-app-subtle flex items-center justify-center">
                        <FileText className="w-5 h-5 text-app-faint" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-[17px] font-semibold leading-tight text-app-text truncate">{report.nom_chantier}</h2>
                        <p className="font-data text-[13px] text-app-muted">N° {report.numero_rapport}</p>
                      </div>
                    </div>
                    <Pastille ton={st.ton}>{st.label}</Pastille>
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
                    <li className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                      Créé le {dateFr(report.date_creation)}
                    </li>
                  </ul>

                  <div className="mt-auto flex items-center gap-2 pt-4 border-t border-app-border">
                    <button type="button" onClick={() => handleView(report)} className="btn btn-soft flex-1">
                      <Eye className="w-4 h-4" aria-hidden="true" />Voir
                    </button>
                    <button type="button" onClick={() => handleEdit(report)} className="btn btn-soft flex-1">
                      <Edit2 className="w-4 h-4" aria-hidden="true" />Modifier
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedReport(report)}
                      aria-label={`Supprimer le rapport ${report.nom_chantier || ''}`}
                      className="w-10 h-10 shrink-0 rounded-lg flex items-center justify-center text-app-danger hover:bg-app-danger-soft transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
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

      <Modal isOpen={!!selectedReport} onClose={() => !deleting && setSelectedReport(null)} title="Supprimer le rapport" size="sm">
        <p className="text-[15px] text-app-text">
          Le rapport <strong className="font-semibold">{selectedReport?.nom_chantier}</strong> sera supprimé définitivement.
        </p>
        <div className="flex justify-end gap-3 mt-6">
          <button type="button" onClick={() => setSelectedReport(null)} disabled={deleting} className="btn btn-soft">Annuler</button>
          <button type="button" onClick={confirmDelete} disabled={deleting} className="btn btn-danger">{deleting ? 'Suppression…' : 'Supprimer'}</button>
        </div>
      </Modal>
    </AppLayout>
  );
}
