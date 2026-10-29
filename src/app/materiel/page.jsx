'use client';

import { useCallback, useEffect, useState } from 'react';
import { Search, Plus, Wrench, MapPin, CalendarClock } from 'lucide-react';
import AppLayout from '../components/AppLayout';
import Modal from '../components/Modal';
import { Alerte, Chargement, EnTetePage, EtatVide, Etiquette, Pastille, useDroits, useFenetreSaisie } from '../components/app/AppKit';
import FormulaireMateriel, { CATEGORIE_LABELS, ETAT_LABELS, ETAT_TON } from '../components/ressources/FormulaireMateriel';

const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

export default function MaterielPage() {
  const [materiel, setMateriel] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [categorie, setCategorie] = useState('');
  const [etat, setEtat] = useState('');
  const [selected, setSelected] = useState(null);
  const ajout = useFenetreSaisie('Abandonner l’ajout du matériel ?');
  const edition = useFenetreSaisie('Abandonner les modifications ?');
  // Ajout et modification réservés à l'admin d'entreprise : les autres consultent la liste
  const gerer = useDroits()('gererEntreprise');
  const Carte = gerer ? 'button' : 'div';

  const fetchMateriel = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams();
      if (search)    p.set('search', search);
      if (categorie) p.set('categorie', categorie);
      if (etat)      p.set('etat', etat);
      const res = await fetch(`/api/materiel?${p.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger le matériel');
      setMateriel(json.data || []);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [search, categorie, etat]);

  // Petit délai pour ne pas interroger l'API à chaque frappe
  useEffect(() => {
    const t = setTimeout(fetchMateriel, 250);
    return () => clearTimeout(t);
  }, [fetchMateriel]);

  // /materiel?ajout=1 (ancienne page /materiel/nouveau) ouvre directement le modal d'ajout
  const { ouvrir: ouvrirAjout } = ajout;
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('ajout') !== '1') return;
    window.history.replaceState(null, '', window.location.pathname);
    ouvrirAjout();
  }, [ouvrirAjout]);

  const ouvrirFiche = (item) => { setSelected(item); edition.ouvrir(); };
  const apresEdition = () => { edition.terminer(); setSelected(null); fetchMateriel(); };

  const filtre = search || categorie || etat;
  const aReparer = materiel.filter((m) => m.etat === 'a_reparer' || m.etat === 'hors_service').length;
  const boutonAjout = gerer && (
    <button type="button" onClick={ajout.ouvrir} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Ajouter du matériel</button>
  );

  return (
    <AppLayout>
      <EnTetePage
        niveau="h1"
        titre="Matériel"
        description={loading || filtre
          ? 'Le parc de matériel de l’entreprise, à affecter ensuite aux chantiers.'
          : `${materiel.length} équipement${materiel.length > 1 ? 's' : ''} au parc${aReparer ? `, dont ${aReparer} à réparer ou hors service` : ''}.`}
        actions={boutonAjout}
      />

      <div className="flex flex-col md:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <label htmlFor="ma-search" className="sr-only">Rechercher du matériel</label>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-faint" aria-hidden="true" />
          <input
            id="ma-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nom, référence ou marque"
            className="input-neu pl-10"
          />
        </div>
        <div className="grid grid-cols-2 gap-3 md:w-[26rem]">
          <div>
            <label htmlFor="ma-filtre-categorie" className="sr-only">Filtrer par catégorie</label>
            <select id="ma-filtre-categorie" value={categorie} onChange={(e) => setCategorie(e.target.value)} className="select-neu">
              <option value="">Toutes les catégories</option>
              {Object.entries(CATEGORIE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ma-filtre-etat" className="sr-only">Filtrer par état</label>
            <select id="ma-filtre-etat" value={etat} onChange={(e) => setEtat(e.target.value)} className="select-neu">
              <option value="">Tous les états</option>
              {Object.entries(ETAT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
        </div>
      </div>

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement du matériel…" />
      ) : materiel.length === 0 ? (
        filtre ? (
          <EtatVide icone={Search} titre="Aucun matériel trouvé" texte="Modifiez la recherche ou les filtres."
            action={<button type="button" onClick={() => { setSearch(''); setCategorie(''); setEtat(''); }} className="btn btn-soft">Effacer les filtres</button>} />
        ) : (
          <EtatVide icone={Wrench} titre="Aucun matériel" texte="Ajoutez vos outils, engins et échafaudages pour savoir où ils sont et quand les entretenir."
            action={boutonAjout} />
        )
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {materiel.map((item) => {
            const maintenanceDepassee = item.date_prochaine_maintenance && new Date(item.date_prochaine_maintenance) < new Date();
            return (
              <li key={item.id_materiel}>
                <Carte
                  {...(gerer && { type: 'button', onClick: () => ouvrirFiche(item) })}
                  className={`flex h-full w-full flex-col text-left rounded-xl bg-app-surface border border-app-border p-5 ${gerer ? 'transition-colors hover:border-app-border-strong hover:bg-app-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3 mb-1">
                    <p className="font-data text-[12px] uppercase tracking-[0.06em] text-app-muted truncate">
                      {item.reference ? `Réf. ${item.reference}` : 'Sans référence'}
                    </p>
                    <Pastille ton={ETAT_TON[item.etat]}>{ETAT_LABELS[item.etat] || item.etat}</Pastille>
                  </div>
                  <p className="text-[17px] font-semibold leading-tight text-app-text">{item.nom}</p>
                  {item.marque && <p className="text-[14px] text-app-muted">{item.marque}</p>}

                  <div className="mt-3 mb-3"><Etiquette>{CATEGORIE_LABELS[item.categorie] || item.categorie}</Etiquette></div>

                  <ul className="mt-auto space-y-1.5 text-[15px] text-app-muted">
                    <li className="flex items-center gap-2 min-w-0">
                      <MapPin className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.localisation || 'Emplacement non renseigné'}</span>
                    </li>
                    {item.date_prochaine_maintenance && (
                      <li className={`flex items-center gap-2 ${maintenanceDepassee ? 'font-semibold text-app-danger' : ''}`}>
                        <CalendarClock className={`w-4 h-4 shrink-0 ${maintenanceDepassee ? '' : 'text-app-faint'}`} aria-hidden="true" />
                        {maintenanceDepassee ? 'Maintenance en retard depuis le ' : 'Maintenance le '}{fmtDate(item.date_prochaine_maintenance)}
                      </li>
                    )}
                  </ul>
                </Carte>
              </li>
            );
          })}
        </ul>
      )}

      <Modal isOpen={gerer && ajout.ouvert} onClose={ajout.fermer} title="Ajouter du matériel" size="lg">
        <FormulaireMateriel
          onModifie={ajout.onModifie}
          onCancel={ajout.fermer}
          onSaved={() => { ajout.terminer(); fetchMateriel(); }}
        />
      </Modal>

      <Modal isOpen={gerer && edition.ouvert && !!selected} onClose={edition.fermer} title={selected?.nom || ''} size="lg">
        {selected && (
          <FormulaireMateriel
            materiel={selected}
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
