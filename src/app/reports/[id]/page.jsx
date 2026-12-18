'use client';
import { use, useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Download, Edit2, Trash2, FileText, Loader2 } from 'lucide-react';
import AppLayout from '../../components/AppLayout';
import Modal from '../../components/Modal';
import { Alerte, Chargement, EnTetePage, EtatVide, Panneau, Pastille, useDroits } from '../../components/app/AppKit';
import {
  statutRapport, nomPersonne, BoutonsDecision, FenetreDecision, envoyerDecision,
} from '../../components/rapports/RapportsKit';
import { PHASES_BADGE } from '../../../../lib/rapport-inspection';

// Consultation d'un rapport d'inspection : contenu, PDF, et actions selon les droits
// (l'auteur modifie ou supprime tant qu'il n'est pas validé ; un chef affecté ou l'admin valide).

const dateFr = (d) => {
  if (!d) return '—';
  const x = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00`) : new Date(d);
  return Number.isNaN(x.getTime()) ? String(d) : x.toLocaleDateString('fr-FR');
};

const AVIS_TON = { 'satisfaisant': 'ok', 'avec réserve': 'alerte', 'avec observation': 'attente' };

// Champs d'identification affichés en tête (libellés du formulaire)
const INFOS = [
  ['noAffaire', 'N° d’affaire'],
  ['noRapport', 'N° de rapport'],
  ['phase', 'Phase'],
  ['dateIntervention', 'Date d’intervention', dateFr],
  ['intervenant', 'Intervenant(s)'],
  ['proprietaire', 'Propriétaire'],
  ['maitreOuvrage', 'Maître d’ouvrage'],
  ['centreTravaux', 'Centre de travaux'],
  ['adresseOuvrage', 'Adresse de l’ouvrage'],
  ['typeOuvrage', 'Type d’ouvrage'],
  ['modeleMaison', 'Modèle de maison'],
  ['nombreNiveaux', 'Nombre de niveaux'],
  ['conducteurTravaux', 'Conducteur de travaux'],
  ['noChantierDossier', 'N° de chantier / dossier'],
  ['entrepriseProjet', 'Entreprise du projet'],
  ['noPlanLSAStandard', 'N° de plan LSA standard'],
  ['personneRencontree', 'Personne rencontrée'],
  ['representantSgtec', 'Représentant du bureau'],
];

function Texte({ titre, children }) {
  if (!children) return null;
  return (
    <Panneau titre={titre} className="mb-6">
      <p className="text-[15px] text-app-text whitespace-pre-wrap">{children}</p>
    </Panneau>
  );
}

function Tableau({ titre, lignes, colonnes }) {
  if (!lignes?.length) return null;
  return (
    <Panneau titre={titre} compteur={lignes.length} className="mb-6" corps={false}>
      <div className="overflow-x-auto">
        <table className="w-full text-[15px]">
          <thead>
            <tr className="border-b border-app-border text-left text-app-muted">
              {colonnes.map(([, libelle]) => <th key={libelle} scope="col" className="px-5 py-3 font-semibold">{libelle}</th>)}
              <th scope="col" className="px-5 py-3 font-semibold">Photo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-app-border">
            {lignes.map((l, i) => (
              <tr key={i} className="align-top">
                {colonnes.map(([cle]) => (
                  <td key={cle} className="px-5 py-3 text-app-text whitespace-pre-wrap">
                    {cle === 'avis' && l.avis
                      ? <Pastille ton={AVIS_TON[l.avis.toLowerCase()] || 'neutre'}>{l.avis}</Pastille>
                      : l[cle] || '—'}
                  </td>
                ))}
                <td className="px-5 py-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {l.photo ? <img src={l.photo} alt={`Photo : ${l.chapitre || 'constat'}`} className="w-24 h-auto rounded border border-app-border" /> : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panneau>
  );
}

export default function RapportInspectionPage({ params }) {
  const { id } = use(params);
  const router = useRouter();
  const { data: session, status } = useSession();
  const peut = useDroits();

  const [rapport, setRapport] = useState(null);
  const [introuvable, setIntrouvable] = useState(false);
  const [error, setError] = useState('');
  const [succes, setSucces] = useState('');
  const [decision, setDecision] = useState(null);
  const [suppression, setSuppression] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [pdfEnCours, setPdfEnCours] = useState(false);

  const charger = useCallback(async () => {
    const res = await fetch(`/api/reports/${id}`);
    const json = await res.json().catch(() => ({}));
    if (res.status === 404 || res.status === 400) { setIntrouvable(true); return; }
    if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger le rapport');
    setRapport(json.data);
  }, [id]);

  useEffect(() => {
    if (status === 'unauthenticated') { router.push('/'); return; }
    if (status !== 'authenticated') return;
    charger().catch((err) => setError(err.message));
  }, [status, router, charger]);

  if (status === 'loading' || (!rapport && !introuvable && !error)) {
    return <AppLayout><Chargement texte="Chargement du rapport…" /></AppLayout>;
  }

  if (introuvable || !rapport) {
    return (
      <AppLayout>
        {error ? <Alerte>{error}</Alerte> : (
          <EtatVide icone={FileText} titre="Rapport introuvable" texte="Ce rapport n’existe pas ou vous n’y avez pas accès."
            action={<Link href="/dashboard" className="btn btn-soft">Retour aux rapports</Link>} />
        )}
      </AppLayout>
    );
  }

  const f = rapport.formulaire;
  const entreprise = Boolean(session?.user?.entrepriseId) && rapport.statut;
  const estAuteur = Number(rapport.id_utilisateur) === Number(session?.user?.id);
  const modifiable = estAuteur && rapport.statut !== 'valide';
  const decidable = entreprise && peut('validerRapport') && !estAuteur && rapport.statut === 'en_attente' && rapport.id_chantier;
  const st = rapport.statut ? statutRapport(rapport.statut) : null;

  const telecharger = async () => {
    setPdfEnCours(true); setError('');
    try {
      const branding = session?.user?.entrepriseId
        ? await fetch('/api/parametres').then((r) => r.json()).then((j) => (j.success ? j.data : {})).catch(() => ({}))
        : {};
      const { telechargerPdfInspection } = await import('../../components/rapports/pdfInspection');
      await telechargerPdfInspection(f, {
        branding,
        etabliLe: rapport.date_modification || rapport.date_creation,
        validation: rapport.statut ? {
          statut: rapport.statut,
          validateur: nomPersonne(rapport.validateur_prenom, rapport.validateur_nom),
          date: rapport.date_validation,
        } : null,
      });
    } catch (err) {
      setError(`Le PDF n’a pas pu être généré : ${err.message || 'erreur inattendue'}`);
    } finally {
      setPdfEnCours(false);
    }
  };

  const decider = async (commentaire) => {
    const message = await envoyerDecision(`/api/reports/${id}/decision`, 'POST', decision.type, commentaire);
    setError(''); setSucces(message);
    setDecision(null);
    await charger();
  };

  const supprimer = async () => {
    setEnCours(true);
    try {
      const res = await fetch(`/api/reports/${id}`, { method: 'DELETE' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Le rapport n’a pas pu être supprimé.');
      router.push(rapport.chantier_numero ? `/chantiers/${rapport.chantier_numero}/rapport-auto` : '/dashboard');
    } catch (err) {
      setError(err.message);
      setSuppression(false);
    } finally {
      setEnCours(false);
    }
  };

  const infos = INFOS.filter(([cle]) => f[cle]);

  return (
    <AppLayout>
      <Link href={rapport.chantier_numero ? `/chantiers/${rapport.chantier_numero}/rapport-auto` : '/dashboard'}
        className="inline-flex items-center gap-2 mb-4 text-[15px] text-app-muted hover:text-app-text">
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        {rapport.id_chantier ? `Rapports du chantier ${rapport.chantier_nom || ''}` : 'Mes rapports'}
      </Link>

      <EnTetePage
        niveau="h1"
        titre={`Rapport d’inspection N° ${f.noRapport || '—'}`}
        description={[
          rapport.chantier_nom || f.proprietaire,
          `rédigé par ${estAuteur ? 'vous' : nomPersonne(rapport.auteur_prenom, rapport.auteur_nom)} le ${dateFr(rapport.date_creation)}`,
        ].filter(Boolean).join(' · ')}
        actions={(
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={telecharger} disabled={pdfEnCours} className="btn btn-soft">
              {pdfEnCours ? <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Download className="w-4 h-4" aria-hidden="true" />}
              PDF
            </button>
            {modifiable && (
              <>
                <Link href={`/reports/${id}/modifier`} className="btn btn-soft">
                  <Edit2 className="w-4 h-4" aria-hidden="true" /> Modifier
                </Link>
                <button type="button" onClick={() => setSuppression(true)} className="btn btn-soft text-app-danger">
                  <Trash2 className="w-4 h-4" aria-hidden="true" /> Supprimer
                </button>
              </>
            )}
            {decidable && <BoutonsDecision onDecider={(type) => setDecision({ type })} />}
          </div>
        )}
      />

      {(error || succes) && (
        <div className="mb-6">{error ? <Alerte>{error}</Alerte> : <Alerte ton="succes">{succes}</Alerte>}</div>
      )}

      {st && (
        <div className="mb-6 rounded-xl border border-app-border bg-app-surface px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <Pastille ton={st.ton}>{st.label}</Pastille>
            {rapport.statut !== 'en_attente' && (
              <span className="text-[15px] text-app-muted">
                par {nomPersonne(rapport.validateur_prenom, rapport.validateur_nom)} le {dateFr(rapport.date_validation)}
              </span>
            )}
          </div>
          {rapport.commentaire && (
            <p className={`mt-2 text-[15px] whitespace-pre-wrap ${rapport.statut === 'rejete' ? 'text-app-danger' : 'text-app-text'}`}>
              {rapport.statut === 'rejete' ? 'Motif : ' : 'Commentaire : '}{rapport.commentaire}
            </p>
          )}
          {rapport.statut === 'rejete' && estAuteur && (
            <p className="mt-2 text-[15px] text-app-muted">Corrigez le rapport : une fois modifié, il repart en validation.</p>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3 mb-6">
        <Panneau titre="Identification" className="lg:col-span-2">
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {infos.map(([cle, libelle, format]) => (
              <div key={cle} className="min-w-0">
                <dt className="font-data text-[12px] uppercase tracking-[0.06em] text-app-faint">{libelle}</dt>
                <dd className="text-[15px] text-app-text break-words">{format ? format(f[cle]) : f[cle]}</dd>
              </div>
            ))}
            {PHASES_BADGE[f.phaseBadge] && (
              <div>
                <dt className="font-data text-[12px] uppercase tracking-[0.06em] text-app-faint">Indicateur de phase</dt>
                <dd><Pastille ton={f.phaseBadge === 'reserve' ? 'attente' : 'cours'}>{PHASES_BADGE[f.phaseBadge]}</Pastille></dd>
              </div>
            )}
          </dl>
        </Panneau>
        <Panneau titre="Photo de couverture">
          {f.coverImage
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={f.coverImage} alt="Photo de couverture du rapport" className="w-full h-auto rounded border border-app-border" />
            : <p className="text-[15px] text-app-muted">Aucune photo.</p>}
        </Panneau>
      </div>

      <Texte titre="Objectif et limites de la prestation">{f.objectifLimites}</Texte>
      <Texte titre="Ouvrage concerné">{f.ouvrageConcerne}</Texte>
      <Tableau titre="Investigation" lignes={f.investigationPoints}
        colonnes={[['chapitre', 'Chapitre'], ['moyen', 'Moyen de contrôle'], ['avis', 'Avis'], ['commentaire', 'Commentaire']]} />
      <Texte titre="Déroulement de la visite">{f.deroulementVisite}</Texte>
      <Tableau titre="Autres points" lignes={f.autresPoints}
        colonnes={[['chapitre', 'Chapitre'], ['element', 'Élément observé'], ['moyen', 'Moyen de contrôle'], ['avis', 'Avis'], ['commentaire', 'Commentaire']]} />
      <Texte titre="Conclusion">{f.conclusion}</Texte>

      <FenetreDecision
        type={decision?.type}
        resume={`N° ${f.noRapport} · rédigé par ${nomPersonne(rapport.auteur_prenom, rapport.auteur_nom)}`}
        onFermer={() => setDecision(null)}
        onConfirmer={decider}
      />

      <Modal isOpen={suppression} onClose={() => !enCours && setSuppression(false)} title="Supprimer le rapport" size="sm">
        <p className="text-[15px] text-app-text">
          Le rapport <strong className="font-semibold">N° {f.noRapport}</strong> sera supprimé définitivement.
        </p>
        <div className="flex justify-end gap-3 mt-6">
          <button type="button" onClick={() => setSuppression(false)} disabled={enCours} className="btn btn-soft">Annuler</button>
          <button type="button" onClick={supprimer} disabled={enCours} className="btn btn-danger">{enCours ? 'Suppression…' : 'Supprimer'}</button>
        </div>
      </Modal>
    </AppLayout>
  );
}
