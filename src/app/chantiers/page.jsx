'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { limiteAuxChantiersAffectes } from '../../../lib/droits';
import { libelleNumero } from '../../../lib/chantier-statut';
import { Search, Plus, MapPin, CalendarDays, ClipboardList, User } from 'lucide-react';
import AppLayout from '../components/AppLayout';
import { ouvrirNouveauChantier } from '../components/chantier/NouveauChantier';
import StatutBadge from '../components/StatutBadge';
import { Alerte, Chargement, EnTetePage, EtatVide, Progression, useDroits } from '../components/app/AppKit';

const STATUTS_FILTRE = [
  ['', 'Tous les statuts'],
  ['planifie', 'Planifié'],
  ['en_cours', 'En cours'],
  ['en_pause', 'En pause'],
  ['termine', 'Terminé'],
  ['annule', 'Annulé'],
];

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date non définie');

export default function ChantiersPage() {
  const [chantiers, setChantiers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statut, setStatut] = useState('');
  const peut = useDroits();
  const { data: session } = useSession();
  const limite = limiteAuxChantiersAffectes(session?.user?.roleEntreprise);

  const fetchChantiers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (statut) params.set('statut', statut);
      const response = await fetch(`/api/chantiers?${params.toString()}`);
      if (!response.ok) throw new Error('Impossible de charger les chantiers');
      const json = await response.json();
      setChantiers(json.data || []);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [search, statut]);

  // Petit délai pour ne pas interroger l'API à chaque frappe
  useEffect(() => {
    const delay = setTimeout(fetchChantiers, 250);
    return () => clearTimeout(delay);
  }, [fetchChantiers]);

  // /chantiers?nouveau=1 (ancienne page /chantiers/nouveau) ouvre directement le modal de création
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('nouveau') !== '1') return;
    window.history.replaceState(null, '', '/chantiers');
    ouvrirNouveauChantier();
  }, []);

  const filtre = search || statut;

  return (
    <AppLayout>
      <EnTetePage
        niveau="h1"
        titre="Chantiers"
        description="Suivez l’avancement de vos chantiers et ouvrez leur fiche en un clic."
        actions={peut('gererChantier') && <button type="button" onClick={ouvrirNouveauChantier} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Nouveau chantier</button>}
      />

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <label htmlFor="ch-search" className="sr-only">Rechercher un chantier</label>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-faint" aria-hidden="true" />
          <input
            id="ch-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nom, référence ou client"
            className="input-neu pl-10"
          />
        </div>
        <div className="sm:w-56">
          <label htmlFor="ch-statut" className="sr-only">Filtrer par statut</label>
          <select id="ch-statut" value={statut} onChange={(e) => setStatut(e.target.value)} className="select-neu">
            {STATUTS_FILTRE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      </div>

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement des chantiers…" />
      ) : chantiers.length === 0 ? (
        filtre ? (
          <EtatVide icone={Search} titre="Aucun chantier trouvé" texte="Modifiez la recherche ou le filtre de statut."
            action={<button type="button" onClick={() => { setSearch(''); setStatut(''); }} className="btn btn-soft">Effacer les filtres</button>} />
        ) : (
          <EtatVide icone={ClipboardList} titre="Aucun chantier"
            texte={limite
              ? `Aucun chantier ne vous est encore confié. Votre administrateur vous en affecte depuis l’onglet Équipe d’un chantier${peut('gererChantier') ? ' ; vous pouvez aussi en créer un' : ''}.`
              : peut('gererChantier') ? 'Créez votre premier chantier pour suivre ses tâches, son équipe et son budget.' : 'Aucun chantier ne vous est encore accessible.'}
            action={peut('gererChantier') && <button type="button" onClick={ouvrirNouveauChantier} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Nouveau chantier</button>} />
        )
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {chantiers.map((chantier) => (
            <li key={chantier.id_chantier}>
              <Link
                href={`/chantiers/${chantier.numero}`}
                className="flex h-full flex-col rounded-xl bg-app-surface border border-app-border p-5 transition-colors hover:border-app-border-strong hover:bg-app-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent"
              >
                <div className="flex items-start justify-between gap-3 mb-1">
                  <p className="font-data text-[12px] uppercase tracking-[0.06em] text-app-muted">
                    {libelleNumero(chantier.numero)}{chantier.reference ? ` · ${chantier.reference}` : ''}
                  </p>
                  <StatutBadge statut={chantier.statut} />
                </div>
                <h2 className="text-[19px] font-semibold leading-[1.15] tracking-[-0.02em] text-app-text mb-3">{chantier.nom}</h2>

                <ul className="space-y-1.5 text-[15px] text-app-muted mb-4">
                  <li className="flex items-center gap-2 min-w-0">
                    <User className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                    <span className="truncate">{chantier.client_nom || 'Client non renseigné'}</span>
                  </li>
                  <li className="flex items-center gap-2 min-w-0">
                    <MapPin className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                    <span className="truncate">{chantier.ville || 'Ville non définie'}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CalendarDays className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                    <span>{fmtDate(chantier.date_debut)}</span>
                  </li>
                </ul>

                <Progression valeur={Math.round(parseFloat(chantier.progression) || 0)} label="Progression" className="mt-auto" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppLayout>
  );
}
