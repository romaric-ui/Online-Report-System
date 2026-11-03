'use client';

import { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck, Globe, Mail, Search, X } from 'lucide-react';
import { Alerte, Chargement, EnTetePage, EtatVide, Etiquette, GrilleKpi, Kpi, Panneau, Pastille } from '../../components/app/AppKit';
import { fmtDateHeure, Pagination } from '../../components/admin/AdminKit';
import { EVENEMENTS } from '../../../../lib/evenements-securite';

const SANS_FILTRE = { niveau: '', type: '', compte: '', ip: '', du: '', au: '' };
const TYPES = Object.entries(EVENEMENTS).sort((a, b) => a[1].libelle.localeCompare(b[1].libelle, 'fr'));

const nomCompte = (prenom, nom, email, id) => {
  const n = `${prenom || ''} ${nom || ''}`.trim();
  if (n) return { titre: n, sous: email };
  return id ? { titre: `Compte n° ${id}`, sous: 'supprimé' } : null;
};

function Evenement({ type }) {
  const def = EVENEMENTS[type] || { niveau: 'info', libelle: type };
  return def.niveau === 'alerte'
    ? <Pastille ton="alerte">{def.libelle}</Pastille>
    : <span className="text-[14px] text-app-text">{def.libelle}</span>;
}

// Compte cliquable : filtre le journal sur lui
function Compte({ compte, id, onFiltrer }) {
  if (!compte) return <span className="text-app-faint">—</span>;
  return (
    <button type="button" onClick={() => onFiltrer(id)} title="Voir les événements de ce compte"
      className="text-left min-w-0 max-w-[14rem] rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent">
      <span className="block text-[14px] font-medium text-app-text truncate hover:underline">{compte.titre}</span>
      {compte.sous && <span className="block font-data text-[12px] text-app-muted truncate">{compte.sous}</span>}
    </button>
  );
}

function Ip({ ip, onFiltrer }) {
  if (!ip) return <span className="text-app-faint">—</span>;
  return (
    <button type="button" onClick={() => onFiltrer(ip)} title="Voir les événements de cette adresse"
      className="font-data text-[13px] text-app-text hover:underline rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent">
      {ip}
    </button>
  );
}

export default function JournalSecuritePage() {
  const [filtres, setFiltres] = useState(SANS_FILTRE);
  const [page, setPage] = useState(1);
  const [donnees, setDonnees] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const charger = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page) });
      for (const [cle, valeur] of Object.entries(filtres)) if (valeur.trim()) params.set(cle, valeur.trim());
      const res = await fetch(`/api/admin/journal?${params}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger le journal');
      setDonnees(json.data);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [filtres, page]);

  useEffect(() => { charger(); }, [charger]);

  const filtrer = useCallback((changements) => { setPage(1); setFiltres((f) => ({ ...f, ...changements })); }, []);

  // Adresse IP tapée : appliquée après une courte pause, pas à chaque touche
  const [ipSaisie, setIpSaisie] = useState('');
  useEffect(() => {
    if (ipSaisie === filtres.ip) return undefined;
    const t = setTimeout(() => filtrer({ ip: ipSaisie }), 400);
    return () => clearTimeout(t);
  }, [ipSaisie, filtres.ip, filtrer]);
  const filtrerIp = (ip) => { setIpSaisie(ip); filtrer({ ip }); };
  const toutEffacer = () => { setIpSaisie(''); setPage(1); setFiltres(SANS_FILTRE); };
  const filtreActif = Object.values(filtres).some((v) => v.trim());
  const evenements = donnees?.evenements || [];
  const stats = donnees?.stats || {};

  const ligne = (ev) => ({
    auteur: nomCompte(ev.prenom, ev.nom, ev.email, ev.id_utilisateur),
    cible: nomCompte(ev.cible_prenom, ev.cible_nom, ev.cible_email, ev.id_cible),
  });

  return (
    <>
      <EnTetePage niveau="h1" titre="Journal de sécurité"
        description="Connexions, accès refusés, limites de tentatives et actions sensibles. Conservé 12 mois." />

      {error && <div className="mb-6"><Alerte action={<button type="button" onClick={charger} className="btn btn-soft">Réessayer</button>}>{error}</Alerte></div>}

      <GrilleKpi>
        <Kpi icone={ShieldAlert} label="Alertes (24 h)" valeur={stats.alertes24h ?? '—'} ton={stats.alertes24h > 0 ? 'alerte' : 'neutre'} />
        <Kpi icone={ShieldCheck} label="Alertes (7 jours)" valeur={stats.alertes7j ?? '—'} />
        <Kpi icone={Globe} label="IP en alerte (24 h)" valeur={stats.ips24h ?? '—'} />
        <Kpi icone={Mail} label="Emails d’alerte (7 jours)" valeur={stats.emails7j ?? '—'} ton={stats.emails7j > 0 ? 'accent' : 'neutre'} />
      </GrilleKpi>

      <div className="space-y-3 mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Niveau" className="flex flex-wrap gap-2">
            {[{ value: '', label: 'Tous' }, { value: 'alerte', label: 'Alertes seulement' }].map((n) => (
              <button key={n.value || 'tous'} type="button" onClick={() => filtrer({ niveau: n.value })} aria-pressed={filtres.niveau === n.value}
                className={`h-10 px-4 rounded-full border text-[15px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent ${
                  filtres.niveau === n.value ? 'border-app-text bg-app-text text-app-bg' : 'border-app-border text-app-muted hover:text-app-text hover:border-app-border-strong'
                }`}>
                {n.label}
              </button>
            ))}
          </div>
          {filtreActif && (
            <button type="button" onClick={toutEffacer} className="btn btn-soft sm:ml-auto">
              <X className="w-4 h-4" aria-hidden="true" /> Effacer les filtres
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2">
            <label htmlFor="jr-type" className="sr-only">Type d’événement</label>
            <select id="jr-type" value={filtres.type} onChange={(e) => filtrer({ type: e.target.value })} className="select-neu">
              <option value="">Tous les événements</option>
              {TYPES.map(([type, def]) => <option key={type} value={type}>{def.libelle}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="jr-ip" className="sr-only">Adresse IP</label>
            <input id="jr-ip" type="search" value={ipSaisie} onChange={(e) => setIpSaisie(e.target.value)}
              placeholder="Adresse IP" className="input-neu font-data" />
          </div>
          <div>
            <label htmlFor="jr-du" className="sr-only">Du</label>
            <input id="jr-du" type="date" value={filtres.du} onChange={(e) => filtrer({ du: e.target.value })} className="input-neu" title="Du" />
          </div>
          <div>
            <label htmlFor="jr-au" className="sr-only">Au</label>
            <input id="jr-au" type="date" value={filtres.au} onChange={(e) => filtrer({ au: e.target.value })} className="input-neu" title="Au" />
          </div>
        </div>
        {filtres.compte && (
          <p className="flex items-center gap-2 text-[14px] text-app-muted">
            Événements du compte n° {filtres.compte}
            <button type="button" onClick={() => filtrer({ compte: '' })} className="btn btn-soft h-8 px-2" aria-label="Retirer le filtre sur le compte">
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </p>
        )}
      </div>

      {loading && !donnees ? (
        <Chargement texte="Chargement du journal…" />
      ) : evenements.length === 0 ? (
        filtreActif ? (
          <EtatVide icone={Search} titre="Aucun événement trouvé" texte="Modifiez ou effacez les filtres."
            action={<button type="button" onClick={toutEffacer} className="btn btn-soft">Effacer les filtres</button>} />
        ) : (
          <EtatVide icone={ShieldCheck} titre="Aucun événement" texte="Les connexions et actions sensibles apparaîtront ici." />
        )
      ) : (
        <Panneau titre="Événements" compteur={donnees.total} corps={false}>
          {/* Tableau sur ordinateur */}
          <div className="hidden lg:block overflow-x-auto" aria-busy={loading}>
            <table className="w-full text-left">
              <thead className="bg-app-subtle border-b border-app-border">
                <tr className="font-data text-[12px] uppercase tracking-[0.08em] text-app-muted">
                  <th scope="col" className="px-5 py-3 font-medium">Date</th>
                  <th scope="col" className="px-4 py-3 font-medium">Événement</th>
                  <th scope="col" className="px-4 py-3 font-medium">Compte</th>
                  <th scope="col" className="px-4 py-3 font-medium">Compte visé</th>
                  <th scope="col" className="px-4 py-3 font-medium">IP</th>
                  <th scope="col" className="px-5 py-3 font-medium">Détail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-app-border">
                {evenements.map((ev) => {
                  const { auteur, cible } = ligne(ev);
                  return (
                    <tr key={ev.id_evenement} className="hover:bg-app-hover align-top">
                      <td className="px-5 py-3 text-[14px] text-app-muted whitespace-nowrap">{fmtDateHeure(ev.created_at)}</td>
                      <td className="px-4 py-3">
                        <Evenement type={ev.type} />
                        {ev.entreprise_nom && <div className="mt-1"><Etiquette>{ev.entreprise_nom}</Etiquette></div>}
                      </td>
                      <td className="px-4 py-3"><Compte compte={auteur} id={ev.id_utilisateur} onFiltrer={(id) => filtrer({ compte: String(id) })} /></td>
                      <td className="px-4 py-3"><Compte compte={cible} id={ev.id_cible} onFiltrer={(id) => filtrer({ compte: String(id) })} /></td>
                      <td className="px-4 py-3"><Ip ip={ev.ip} onFiltrer={filtrerIp} /></td>
                      <td className="px-5 py-3 text-[14px] text-app-muted break-words max-w-[28rem]">{ev.detail || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Liste sur tablette et mobile */}
          <ul className="lg:hidden divide-y divide-app-border" aria-busy={loading}>
            {evenements.map((ev) => {
              const { auteur, cible } = ligne(ev);
              return (
                <li key={ev.id_evenement} className="px-5 py-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Evenement type={ev.type} />
                    <span className="font-data text-[12px] text-app-muted">{fmtDateHeure(ev.created_at)}</span>
                  </div>
                  <div className="flex flex-wrap gap-x-6 gap-y-2">
                    {auteur && <Compte compte={auteur} id={ev.id_utilisateur} onFiltrer={(id) => filtrer({ compte: String(id) })} />}
                    {cible && (
                      <span className="flex items-start gap-1.5 text-[13px] text-app-faint">
                        visé : <Compte compte={cible} id={ev.id_cible} onFiltrer={(id) => filtrer({ compte: String(id) })} />
                      </span>
                    )}
                    <Ip ip={ev.ip} onFiltrer={filtrerIp} />
                  </div>
                  {ev.detail && <p className="text-[14px] text-app-muted break-words">{ev.detail}</p>}
                </li>
              );
            })}
          </ul>

          <Pagination page={donnees.page} total={donnees.pages} onChange={setPage} libelle="Pages du journal" />
        </Panneau>
      )}
    </>
  );
}
