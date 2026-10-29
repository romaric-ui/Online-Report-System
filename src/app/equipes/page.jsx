'use client';

import { useCallback, useEffect, useState } from 'react';
import { Search, Plus, Users, Phone, Euro, CalendarDays } from 'lucide-react';
import AppLayout from '../components/AppLayout';
import Modal from '../components/Modal';
import { Alerte, Chargement, EnTetePage, EtatVide, Pastille, useDroits, useFenetreSaisie } from '../components/app/AppKit';
import FormulaireOuvrier, { STATUT_OUVRIER } from '../components/ressources/FormulaireOuvrier';

const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

export default function EquipesPage() {
  const [ouvriers, setOuvriers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statut, setStatut] = useState('');
  const [selected, setSelected] = useState(null);
  const ajout = useFenetreSaisie('Abandonner l’ajout de l’ouvrier ?');
  const edition = useFenetreSaisie('Abandonner les modifications ?');
  // Ajout et modification réservés à l'admin d'entreprise : les autres consultent la liste
  const gerer = useDroits()('gererEntreprise');
  const Carte = gerer ? 'button' : 'div';

  const fetchOuvriers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams();
      if (search) p.set('search', search);
      if (statut) p.set('statut', statut);
      const res = await fetch(`/api/ouvriers?${p.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger les ouvriers');
      setOuvriers(json.data || []);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [search, statut]);

  // Petit délai pour ne pas interroger l'API à chaque frappe
  useEffect(() => {
    const t = setTimeout(fetchOuvriers, 250);
    return () => clearTimeout(t);
  }, [fetchOuvriers]);

  // /equipes?ajout=1 (ancienne page /equipes/nouveau) ouvre directement le modal d'ajout
  const { ouvrir: ouvrirAjout } = ajout;
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('ajout') !== '1') return;
    window.history.replaceState(null, '', window.location.pathname);
    ouvrirAjout();
  }, [ouvrirAjout]);

  const ouvrirFiche = (o) => { setSelected(o); edition.ouvrir(); };
  const apresEdition = () => { edition.terminer(); setSelected(null); fetchOuvriers(); };

  const filtre = search || statut;
  const actifs = ouvriers.filter((o) => o.statut === 'actif').length;
  const boutonAjout = gerer && (
    <button type="button" onClick={ajout.ouvrir} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Ajouter un ouvrier</button>
  );

  return (
    <AppLayout>
      <EnTetePage
        niveau="h1"
        titre="Ouvriers"
        description={loading || filtre
          ? 'Les ouvriers de l’entreprise, à affecter ensuite aux chantiers.'
          : `${ouvriers.length} ouvrier${ouvriers.length > 1 ? 's' : ''}, dont ${actifs} actif${actifs > 1 ? 's' : ''}. Affectez-les ensuite depuis l’onglet Équipe d’un chantier.`}
        actions={boutonAjout}
      />

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <label htmlFor="ou-search" className="sr-only">Rechercher un ouvrier</label>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-faint" aria-hidden="true" />
          <input
            id="ou-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nom, prénom ou poste"
            className="input-neu pl-10"
          />
        </div>
        <div className="sm:w-56">
          <label htmlFor="ou-filtre-statut" className="sr-only">Filtrer par statut</label>
          <select id="ou-filtre-statut" value={statut} onChange={(e) => setStatut(e.target.value)} className="select-neu">
            <option value="">Tous les statuts</option>
            {Object.entries(STATUT_OUVRIER).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
          </select>
        </div>
      </div>

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement des ouvriers…" />
      ) : ouvriers.length === 0 ? (
        filtre ? (
          <EtatVide icone={Search} titre="Aucun ouvrier trouvé" texte="Modifiez la recherche ou le filtre de statut."
            action={<button type="button" onClick={() => { setSearch(''); setStatut(''); }} className="btn btn-soft">Effacer les filtres</button>} />
        ) : (
          <EtatVide icone={Users} titre="Aucun ouvrier" texte="Ajoutez vos ouvriers pour constituer les équipes de vos chantiers et suivre leurs heures."
            action={boutonAjout} />
        )
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {ouvriers.map((o) => {
            const st = STATUT_OUVRIER[o.statut];
            return (
              <li key={o.id_ouvrier}>
                <Carte
                  {...(gerer && { type: 'button', onClick: () => ouvrirFiche(o) })}
                  className={`flex h-full w-full flex-col text-left rounded-xl bg-app-surface border border-app-border p-5 ${gerer ? 'transition-colors hover:border-app-border-strong hover:bg-app-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span aria-hidden="true" className="w-11 h-11 shrink-0 rounded-full border border-app-border bg-app-subtle flex items-center justify-center font-data text-[15px] font-semibold text-app-text">
                        {(o.prenom?.[0] || '').toUpperCase()}{(o.nom?.[0] || '').toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[17px] font-semibold leading-tight text-app-text truncate">{o.prenom} {o.nom}</p>
                        <p className="text-[14px] text-app-muted truncate">{o.poste || 'Poste non renseigné'}{o.specialite ? ` · ${o.specialite}` : ''}</p>
                      </div>
                    </div>
                    <Pastille ton={st?.ton}>{st?.label ?? o.statut}</Pastille>
                  </div>

                  <ul className="mt-auto space-y-1.5 text-[15px] text-app-muted">
                    <li className="flex items-center gap-2">
                      <Phone className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                      {o.telephone || 'Téléphone non renseigné'}
                    </li>
                    {o.taux_horaire && (
                      <li className="flex items-center gap-2">
                        <Euro className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                        {parseFloat(o.taux_horaire).toFixed(2).replace('.', ',')} € de l’heure
                      </li>
                    )}
                    {o.date_embauche && (
                      <li className="flex items-center gap-2">
                        <CalendarDays className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                        Embauche&nbsp;: {fmtDate(o.date_embauche)}
                      </li>
                    )}
                  </ul>
                </Carte>
              </li>
            );
          })}
        </ul>
      )}

      <Modal isOpen={gerer && ajout.ouvert} onClose={ajout.fermer} title="Ajouter un ouvrier" size="md">
        <FormulaireOuvrier
          onModifie={ajout.onModifie}
          onCancel={ajout.fermer}
          onSaved={() => { ajout.terminer(); fetchOuvriers(); }}
        />
      </Modal>

      <Modal isOpen={gerer && edition.ouvert && !!selected} onClose={edition.fermer} title={selected ? `${selected.prenom} ${selected.nom}` : ''} size="md">
        {selected && (
          <FormulaireOuvrier
            ouvrier={selected}
            onModifie={edition.onModifie}
            onCancel={edition.fermer}
            onSaved={apresEdition}
            onSupprime={apresEdition}
          />
        )}
      </Modal>
    </AppLayout>
  );
}
