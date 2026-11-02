'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { Search, UserPlus, Users, Shield, Ban, Eye, CheckCircle, Trash2, Mail } from 'lucide-react';
import Modal from '../../components/Modal';
import { Alerte, Chargement, EnTetePage, EtatVide, Etiquette, GrilleKpi, Kpi, Panneau, Pastille, useFenetreSaisie } from '../../components/app/AppKit';
import { Avatar, Confirmation, fmtDate, fmtDateHeure, Info, Pagination } from '../../components/admin/AdminKit';
import FormulaireCompte from '../../components/admin/FormulaireCompte';

const PAR_PAGE = 10;

const ACTIONS = {
  block:   { titre: 'Bloquer le compte',   libelle: 'Bloquer',   texte: 'La personne sera déconnectée et ne pourra plus se connecter.', succes: 'Compte bloqué.' },
  unblock: { titre: 'Débloquer le compte', libelle: 'Débloquer', texte: 'La personne pourra de nouveau se connecter.', succes: 'Compte débloqué.' },
  delete:  { titre: 'Supprimer le compte', libelle: 'Supprimer', texte: 'Le compte et tous ses rapports seront supprimés. Cette action est définitive.', succes: 'Compte supprimé.', danger: true },
};

const estGoogle = (u) => u.provider === 'google';
const nomComplet = (u) => `${u.prenom || ''} ${u.nom || ''}`.trim() || 'Sans nom';

function BoutonIcone({ label, onClick, children, danger = false }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      className={`w-9 h-9 rounded-md border border-app-border flex items-center justify-center text-app-muted transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent ${danger ? 'hover:text-app-danger hover:border-app-danger' : 'hover:text-app-text hover:border-app-border-strong'}`}>
      {children}
    </button>
  );
}

export default function AdminUsersPage() {
  const { data: session } = useSession();
  const monId = Number(session?.user?.id);

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [succes, setSucces] = useState('');
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [role, setRole] = useState('');
  const [statut, setStatut] = useState('');
  const [page, setPage] = useState(1);

  const [fiche, setFiche] = useState(null);
  const [action, setAction] = useState(null); // { type, user }
  const [actionEnCours, setActionEnCours] = useState(false);
  const [actionErreur, setActionErreur] = useState('');
  const creation = useFenetreSaisie('Abandonner la création du compte ?');

  const charger = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/admin/users');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger les utilisateurs');
      setUsers(json.data || []);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { charger(); }, [charger]);

  // ?statut=bloque (accès rapide du tableau de bord) et ?ajout=1 (ancienne page « Créer un admin »)
  const { ouvrir: ouvrirCreation } = creation;
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get('statut') === 'bloque' || p.get('filter') === 'block') setStatut('blocked');
    if (p.get('ajout') === '1') ouvrirCreation();
    if (p.toString()) window.history.replaceState(null, '', window.location.pathname);
  }, [ouvrirCreation]);

  const filtres = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) =>
      (!q || nomComplet(u).toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q))
      && (!type || (type === 'google') === estGoogle(u))
      && (!role || u.role === role)
      && (!statut || u.status === statut));
  }, [users, search, type, role, statut]);

  useEffect(() => { setPage(1); }, [search, type, role, statut]);

  const totalPages = Math.max(1, Math.ceil(filtres.length / PAR_PAGE));
  const pageCourante = Math.min(page, totalPages);
  const visibles = filtres.slice((pageCourante - 1) * PAR_PAGE, pageCourante * PAR_PAGE);
  const filtreActif = search || type || role || statut;

  const kpi = {
    total: users.length,
    admins: users.filter((u) => u.role === 'admin').length,
    bloques: users.filter((u) => u.status === 'blocked').length,
    google: users.filter(estGoogle).length,
  };

  // Une seule fenêtre à la fois : la confirmation remplace la fiche
  const demander = (t, user) => { setFiche(null); setActionErreur(''); setSucces(''); setAction({ type: t, user }); };

  const confirmer = async () => {
    if (!action) return;
    setActionEnCours(true);
    setActionErreur('');
    try {
      const id = action.user.id_utilisateur;
      const res = await fetch(`/api/admin/users/${id}`, action.type === 'delete'
        ? { method: 'DELETE' }
        : { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: action.type }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'L’action n’a pas pu être effectuée.');
      setSucces(`${ACTIONS[action.type].succes} (${nomComplet(action.user)})`);
      setAction(null);
      setFiche(null);
      await charger();
    } catch (err) {
      setActionErreur(err.message || 'Erreur inattendue');
    } finally {
      setActionEnCours(false);
    }
  };

  const apresCreation = (compte) => {
    creation.terminer();
    setSucces(`Compte ${compte.role === 'admin' ? 'administrateur' : 'utilisateur'} créé pour ${compte.prenom} ${compte.nom}.`);
    charger();
  };

  const actionsLigne = (u) => {
    if (u.id_utilisateur === monId) return <Etiquette>Vous</Etiquette>;
    const voir = <BoutonIcone label={`Voir ${nomComplet(u)}`} onClick={() => setFiche(u)}><Eye className="w-4 h-4" /></BoutonIcone>;
    // Un autre administrateur ne se bloque ni ne se supprime depuis le back-office (refusé par l'API)
    if (u.role === 'admin') return <div className="flex items-center gap-1.5">{voir}</div>;
    return (
      <div className="flex items-center gap-1.5">
        {voir}
        {u.status === 'blocked' ? (
          <BoutonIcone label={`Débloquer ${nomComplet(u)}`} onClick={() => demander('unblock', u)}><CheckCircle className="w-4 h-4" /></BoutonIcone>
        ) : (
          <BoutonIcone label={`Bloquer ${nomComplet(u)}`} onClick={() => demander('block', u)}><Ban className="w-4 h-4" /></BoutonIcone>
        )}
        <BoutonIcone danger label={`Supprimer ${nomComplet(u)}`} onClick={() => demander('delete', u)}><Trash2 className="w-4 h-4" /></BoutonIcone>
      </div>
    );
  };

  const pastilleStatut = (u) => u.status === 'blocked'
    ? <Pastille ton="alerte">Bloqué</Pastille>
    : <Pastille ton="ok">Actif</Pastille>;

  const etiquetteRole = (u) => u.role === 'admin' ? <Etiquette>Administrateur</Etiquette> : <Etiquette>Utilisateur</Etiquette>;

  return (
    <>
      <EnTetePage
        niveau="h1"
        titre="Utilisateurs"
        description="Tous les comptes de la plateforme : blocage, suppression et création de comptes."
        actions={<button type="button" onClick={() => { setSucces(''); creation.ouvrir(); }} className="btn btn-primary"><UserPlus className="w-4 h-4" aria-hidden="true" /> Créer un compte</button>}
      />

      {error && <div className="mb-6"><Alerte action={<button type="button" onClick={charger} className="btn btn-soft">Réessayer</button>}>{error}</Alerte></div>}
      {succes && <div className="mb-6"><Alerte ton="succes">{succes}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement des utilisateurs…" />
      ) : (
        <>
          <GrilleKpi>
            <Kpi icone={Users} label="Comptes" valeur={kpi.total} />
            <Kpi icone={Shield} label="Administrateurs" valeur={kpi.admins} />
            <Kpi icone={Ban} label="Bloqués" valeur={kpi.bloques} ton={kpi.bloques > 0 ? 'alerte' : 'neutre'} />
            <Kpi icone={Mail} label="Connexion Google" valeur={kpi.google} sous={`${kpi.total - kpi.google} par email`} />
          </GrilleKpi>

          <div className="flex flex-col lg:flex-row gap-3 mb-6">
            <div className="relative flex-1">
              <label htmlFor="adm-u-search" className="sr-only">Rechercher un utilisateur</label>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-app-faint" aria-hidden="true" />
              <input id="adm-u-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Nom, prénom ou email" className="input-neu pl-10" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 lg:w-[34rem]">
              <div>
                <label htmlFor="adm-u-type" className="sr-only">Type de connexion</label>
                <select id="adm-u-type" value={type} onChange={(e) => setType(e.target.value)} className="select-neu">
                  <option value="">Google ou email</option>
                  <option value="google">Google</option>
                  <option value="email">Email</option>
                </select>
              </div>
              <div>
                <label htmlFor="adm-u-role" className="sr-only">Rôle</label>
                <select id="adm-u-role" value={role} onChange={(e) => setRole(e.target.value)} className="select-neu">
                  <option value="">Tous les rôles</option>
                  <option value="admin">Administrateurs</option>
                  <option value="user">Utilisateurs</option>
                </select>
              </div>
              <div>
                <label htmlFor="adm-u-statut" className="sr-only">Statut</label>
                <select id="adm-u-statut" value={statut} onChange={(e) => setStatut(e.target.value)} className="select-neu">
                  <option value="">Tous les statuts</option>
                  <option value="active">Actifs</option>
                  <option value="blocked">Bloqués</option>
                </select>
              </div>
            </div>
          </div>

          {filtres.length === 0 ? (
            filtreActif ? (
              <EtatVide icone={Search} titre="Aucun compte trouvé" texte="Modifiez la recherche ou les filtres."
                action={<button type="button" onClick={() => { setSearch(''); setType(''); setRole(''); setStatut(''); }} className="btn btn-soft">Effacer les filtres</button>} />
            ) : (
              <EtatVide icone={Users} titre="Aucun compte" texte="Les comptes créés sur la plateforme apparaîtront ici." />
            )
          ) : (
            <Panneau titre="Comptes" compteur={filtres.length} corps={false}>
              {/* Tableau sur ordinateur */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-app-subtle border-b border-app-border">
                    <tr className="font-data text-[12px] uppercase tracking-[0.08em] text-app-muted">
                      <th scope="col" className="px-5 py-3 font-medium">Nom</th>
                      <th scope="col" className="px-4 py-3 font-medium">Connexion</th>
                      <th scope="col" className="px-4 py-3 font-medium">Rôle</th>
                      <th scope="col" className="px-4 py-3 font-medium">Statut</th>
                      <th scope="col" className="px-4 py-3 font-medium">Inscrit le</th>
                      <th scope="col" className="px-4 py-3 font-medium">Dernière connexion</th>
                      <th scope="col" className="px-5 py-3 font-medium"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-app-border">
                    {visibles.map((u) => (
                      <tr key={u.id_utilisateur} className="hover:bg-app-hover">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar prenom={u.prenom} nom={u.nom} />
                            <div className="min-w-0">
                              <p className="text-[15px] font-semibold text-app-text truncate">{nomComplet(u)}</p>
                              <p className="font-data text-[13px] text-app-muted truncate">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3"><Etiquette>{estGoogle(u) ? 'Google' : 'Email'}</Etiquette></td>
                        <td className="px-4 py-3">{etiquetteRole(u)}</td>
                        <td className="px-4 py-3">{pastilleStatut(u)}</td>
                        <td className="px-4 py-3 text-[14px] text-app-muted whitespace-nowrap">{fmtDate(u.date_creation)}</td>
                        <td className="px-4 py-3 text-[14px] text-app-muted whitespace-nowrap">{u.derniere_connexion ? fmtDate(u.derniere_connexion) : 'Jamais'}</td>
                        <td className="px-5 py-3"><div className="flex justify-end">{actionsLigne(u)}</div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Liste sur tablette étroite et mobile */}
              <ul className="md:hidden divide-y divide-app-border">
                {visibles.map((u) => (
                  <li key={u.id_utilisateur} className="px-5 py-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <Avatar prenom={u.prenom} nom={u.nom} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold text-app-text truncate">{nomComplet(u)}</p>
                        <p className="font-data text-[13px] text-app-muted truncate">{u.email}</p>
                      </div>
                      {pastilleStatut(u)}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap gap-1.5">
                        <Etiquette>{estGoogle(u) ? 'Google' : 'Email'}</Etiquette>
                        {etiquetteRole(u)}
                      </div>
                      {actionsLigne(u)}
                    </div>
                  </li>
                ))}
              </ul>

              <Pagination page={pageCourante} total={totalPages} onChange={setPage} libelle="Pages des comptes" />
            </Panneau>
          )}
        </>
      )}

      {/* Fiche d'un compte */}
      <Modal isOpen={!!fiche} onClose={() => setFiche(null)} title="Fiche du compte" size="md">
        {fiche && (
          <div className="space-y-5">
            <div className="flex items-center gap-4">
              <Avatar prenom={fiche.prenom} nom={fiche.nom} taille="w-14 h-14" />
              <div className="min-w-0">
                <p className="text-lg font-semibold text-app-text truncate">{nomComplet(fiche)}</p>
                <p className="font-data text-[14px] text-app-muted truncate">{fiche.email}</p>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-4">
              <Info label="Statut">{pastilleStatut(fiche)}</Info>
              <Info label="Rôle">{fiche.role === 'admin' ? 'Administrateur' : 'Utilisateur'}</Info>
              <Info label="Connexion">{estGoogle(fiche) ? 'Google' : 'Email et mot de passe'}</Info>
              <Info label="Email vérifié">{fiche.email_verifie ? 'Oui' : 'Non'}</Info>
              <Info label="Téléphone">{fiche.telephone}</Info>
              <Info label="Compte">{fiche.id_entreprise ? 'Entreprise' : 'Particulier'}</Info>
              <Info label="Inscrit le">{fmtDate(fiche.date_creation)}</Info>
              <Info label="Dernière connexion">{fiche.derniere_connexion ? fmtDateHeure(fiche.derniere_connexion) : 'Jamais'}</Info>
            </dl>
            {fiche.id_utilisateur === monId || fiche.role === 'admin' ? (
              <div className="flex justify-end pt-2"><button type="button" onClick={() => setFiche(null)} className="btn btn-soft">Fermer</button></div>
            ) : (
            <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-3 pt-2">
              <button type="button" onClick={() => demander('delete', fiche)} className="btn btn-danger sm:mr-auto">
                <Trash2 className="w-4 h-4" aria-hidden="true" /> Supprimer
              </button>
              <button type="button" onClick={() => setFiche(null)} className="btn btn-soft">Fermer</button>
              {fiche.status === 'blocked' ? (
                <button type="button" onClick={() => demander('unblock', fiche)} className="btn btn-primary"><CheckCircle className="w-4 h-4" aria-hidden="true" /> Débloquer</button>
              ) : (
                <button type="button" onClick={() => demander('block', fiche)} className="btn btn-primary"><Ban className="w-4 h-4" aria-hidden="true" /> Bloquer</button>
              )}
            </div>
            )}
          </div>
        )}
      </Modal>

      {/* Confirmation d'une action */}
      {action && (
        <Confirmation
          isOpen
          onClose={() => setAction(null)}
          titre={ACTIONS[action.type].titre}
          libelle={ACTIONS[action.type].libelle}
          danger={!!ACTIONS[action.type].danger}
          enCours={actionEnCours}
          erreur={actionErreur}
          onConfirmer={confirmer}
        >
          <p><strong className="text-app-text">{nomComplet(action.user)}</strong> · <span className="font-data">{action.user.email}</span></p>
          <p>{ACTIONS[action.type].texte}</p>
        </Confirmation>
      )}

      <Modal isOpen={creation.ouvert} onClose={creation.fermer} title="Créer un compte" size="lg">
        <FormulaireCompte onSaved={apresCreation} onCancel={creation.fermer} onModifie={creation.onModifie} />
      </Modal>
    </>
  );
}
