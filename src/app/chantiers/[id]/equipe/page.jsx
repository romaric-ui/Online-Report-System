'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { UserPlus, UserMinus, Users, Pencil } from 'lucide-react';
import Modal from '../../../components/Modal';
import { Alerte, Champ, Chargement, EnTetePage, EtatVide, Pastille, Panneau, dateSaisie, useDroits } from '../../../components/app/AppKit';
import FormulaireOuvrier from '../../../components/ressources/FormulaireOuvrier';
import ChefsChantier from '../../../components/chantier/ChefsChantier';
import { estTerminee, libellePeriode } from '../../../../../lib/affectations';

const aujourdhui = () => dateSaisie(new Date());
const FORM_VIDE = () => ({ id_affectation: null, id_ouvrier: '', date_debut: aujourdhui(), date_fin: '', role_chantier: '' });

export default function ChantierEquipePage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  // Créer dans le parc de l'entreprise est réservé à l'admin ; affecter, à l'admin et au chef de chantier
  const peut = useDroits();
  const creer = peut('gererEntreprise');
  const affecter = peut('gererChantier');

  const [equipe, setEquipe] = useState([]);
  const [ouvriersDisponibles, setOuvriersDisponibles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState({});
  const [showModal, setShowModal] = useState(false);
  // Dans le modal : création d'un ouvrier absent de la liste, puis retour à l'affectation
  const [creation, setCreation] = useState(false);
  const [form, setForm] = useState(FORM_VIDE);

  const fetchEquipe = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/chantiers/${id}/equipe`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Impossible de charger l'équipe");
      setEquipe(json.data || []);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [id]);

  const chargerOuvriers = useCallback(() => (
    fetch('/api/ouvriers?limit=200&statut=actif')
      .then((r) => r.json())
      .then((j) => { if (j.success) setOuvriersDisponibles(j.data || []); })
      .catch(() => {})
  ), []);

  useEffect(() => {
    fetchEquipe();
    chargerOuvriers();
  }, [fetchEquipe, chargerOuvriers]);

  const ouvrierCree = async ({ id_ouvrier }) => {
    await chargerOuvriers();
    setForm((prev) => ({ ...prev, id_ouvrier: String(id_ouvrier) }));
    setCreation(false);
  };

  const handleFormChange = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const ouvrir = () => {
    setForm(FORM_VIDE());
    setFormError('');
    setCreation(false);
    setShowModal(true);
  };

  const modifier = (a) => {
    setForm({
      id_affectation: a.id_affectation,
      id_ouvrier: String(a.id_ouvrier),
      nom: `${a.prenom} ${a.nom}`,
      date_debut: dateSaisie(a.date_debut),
      date_fin: dateSaisie(a.date_fin),
      role_chantier: a.role_chantier || '',
    });
    setFormError('');
    setCreation(false);
    setShowModal(true);
  };

  const handleEnregistrer = async (e) => {
    e.preventDefault();
    if (!form.id_ouvrier) { setFormError('Sélectionnez un ouvrier.'); return; }
    if (!form.date_debut) { setFormError('La date de début est requise.'); return; }
    if (form.date_fin && form.date_fin < form.date_debut) { setFormError('La date de fin doit être après la date de début.'); return; }
    setSaving(true);
    setFormError('');
    try {
      const res = await fetch(`/api/chantiers/${id}/equipe`, {
        method: form.id_affectation ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_affectation: form.id_affectation || undefined,
          id_ouvrier: form.id_ouvrier,
          date_debut: form.date_debut,
          date_fin: form.date_fin || null,
          role_chantier: form.role_chantier,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Erreur lors de l'enregistrement");
      setShowModal(false);
      fetchEquipe();
    } catch (err) {
      setFormError(err.message || 'Erreur inattendue');
    } finally {
      setSaving(false);
    }
  };

  const handleRetirer = async (ouvrier) => {
    if (!confirm(`Retirer ${ouvrier.prenom} ${ouvrier.nom} du chantier ? S’il y a déjà été pointé, son affectation s’arrête aujourd’hui et ses pointages sont conservés.`)) return;
    setRemoving((prev) => ({ ...prev, [ouvrier.id_affectation]: true }));
    setInfo('');
    try {
      const res = await fetch(`/api/chantiers/${id}/equipe?id_affectation=${ouvrier.id_affectation}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors du retrait');
      if (json.data?.terminee) setInfo(`${ouvrier.prenom} ${ouvrier.nom} ne fait plus partie de l’équipe depuis aujourd’hui. Ses pointages sont conservés.`);
      fetchEquipe();
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setRemoving((prev) => ({ ...prev, [ouvrier.id_affectation]: false }));
    }
  };

  const actuels = equipe.filter((a) => !estTerminee(a, aujourdhui()));
  const anciens = equipe.filter((a) => estTerminee(a, aujourdhui()));
  // Un ouvrier déjà dans l'équipe (en cours ou à venir) ne se réaffecte pas ; un ancien, si
  const affectesIds = new Set(actuels.map((o) => o.id_ouvrier));
  const disponibles = ouvriersDisponibles.filter((o) => !affectesIds.has(o.id_ouvrier));
  const boutonAffecter = affecter && (
    <button type="button" onClick={ouvrir} className="btn btn-primary"><UserPlus className="w-4 h-4" aria-hidden="true" /> Affecter un ouvrier</button>
  );

  const ligne = (a, termine) => (
    <li key={a.id_affectation} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4">
      <div className="flex items-center gap-4 min-w-0">
        <div aria-hidden="true" className="w-11 h-11 rounded-full bg-app-subtle border border-app-border flex items-center justify-center text-app-text font-semibold shrink-0">
          {a.prenom?.charAt(0)}{a.nom?.charAt(0)}
        </div>
        <div className="min-w-0">
          <p className="text-[17px] font-semibold text-app-text truncate">
            {a.prenom} {a.nom}
            {!termine && dateSaisie(a.date_debut) > aujourdhui() && <Pastille ton="attente" className="ml-2 align-middle">À venir</Pastille>}
          </p>
          <p className="text-[15px] text-app-muted">
            {a.role_chantier || a.poste || 'Sans rôle précisé'} · {libellePeriode(a, aujourdhui())}
          </p>
        </div>
      </div>
      {affecter && (
        <div className="flex gap-2 shrink-0">
          <button type="button" onClick={() => modifier(a)} className="btn btn-soft">
            <Pencil className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Modifier</span>
            <span className="sr-only sm:hidden">Modifier l’affectation de {a.prenom} {a.nom}</span>
          </button>
          {!termine && (
            <button
              type="button"
              onClick={() => handleRetirer(a)}
              disabled={removing[a.id_affectation]}
              className="btn btn-soft text-app-danger"
            >
              <UserMinus className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">{removing[a.id_affectation] ? 'Retrait…' : 'Retirer'}</span>
              <span className="sr-only sm:hidden">Retirer {a.prenom} {a.nom}</span>
            </button>
          )}
        </div>
      )}
    </li>
  );

  return (
    <>
      <EnTetePage
        titre="Équipe"
        description={`${actuels.length} ouvrier${actuels.length > 1 ? 's' : ''} affecté${actuels.length > 1 ? 's' : ''} à ce chantier`}
        actions={boutonAffecter}
      />

      <ChefsChantier chantierId={id} />

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}
      {info && <div className="mb-5"><Alerte ton="succes">{info}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement de l'équipe…" />
      ) : equipe.length === 0 ? (
        <EtatVide icone={Users} titre="Aucun ouvrier affecté" texte="Affectez des ouvriers de votre entreprise pour suivre leur pointage sur ce chantier."
          action={boutonAffecter} />
      ) : (
        <div className="space-y-6">
          {actuels.length > 0 ? (
            <ul className="rounded-xl border border-app-border bg-app-surface divide-y divide-app-border">
              {actuels.map((a) => ligne(a, false))}
            </ul>
          ) : (
            <p className="text-[15px] text-app-muted">Aucun ouvrier affecté en ce moment.</p>
          )}
          {anciens.length > 0 && (
            <Panneau titre="Affectations terminées" compteur={anciens.length} corps={false}>
              <ul className="divide-y divide-app-border">
                {anciens.map((a) => ligne(a, true))}
              </ul>
            </Panneau>
          )}
        </div>
      )}

      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={creation ? 'Nouvel ouvrier' : form.id_affectation ? 'Modifier l’affectation' : 'Affecter un ouvrier'}
      >
        {creer && creation ? (
          <FormulaireOuvrier onSaved={ouvrierCree} onCancel={() => setCreation(false)} />
        ) : (
        <form onSubmit={handleEnregistrer} className="space-y-4">
          <Alerte>{formError}</Alerte>
          {form.id_affectation ? (
            <p className="text-[17px] font-semibold text-app-text">{form.nom}</p>
          ) : (
            <>
              <Champ label="Ouvrier *" htmlFor="e-ouvrier">
                <select id="e-ouvrier" value={form.id_ouvrier} onChange={handleFormChange('id_ouvrier')} className="select-neu" required>
                  <option value="">Sélectionner un ouvrier</option>
                  {disponibles.map((o) => (
                    <option key={o.id_ouvrier} value={o.id_ouvrier}>{o.prenom} {o.nom}{o.poste ? ` · ${o.poste}` : ''}</option>
                  ))}
                </select>
              </Champ>
              {(creer || disponibles.length === 0) && (
                <p className="text-[15px] text-app-muted">
                  {disponibles.length === 0 ? 'Aucun ouvrier disponible.' : 'L’ouvrier n’est pas dans la liste ?'}{' '}
                  {creer
                    ? <button type="button" onClick={() => setCreation(true)} className="font-semibold text-app-accent-text hover:underline">Créer un ouvrier</button>
                    : 'Demandez à l’administrateur de l’entreprise de l’ajouter.'}
                </p>
              )}
            </>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Champ label="Date de début *" htmlFor="e-debut">
              <input id="e-debut" type="date" value={form.date_debut} onChange={handleFormChange('date_debut')} className="input-neu" required />
            </Champ>
            <Champ label="Date de fin" htmlFor="e-fin" aide="Facultative : laissez vide tant qu’il reste sur le chantier.">
              <input id="e-fin" type="date" value={form.date_fin} min={form.date_debut || undefined} onChange={handleFormChange('date_fin')} className="input-neu" />
            </Champ>
          </div>
          <Champ label="Rôle sur ce chantier" htmlFor="e-role">
            <input id="e-role" value={form.role_chantier} onChange={handleFormChange('role_chantier')} placeholder="Ex. : maçon, manœuvre" className="input-neu" />
          </Champ>
          <p className="text-[13px] text-app-faint">
            Un jour hors de cette période peut quand même être pointé : la page Pointage vous demandera alors s’il faut étendre l’affectation.
          </p>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn btn-soft">Annuler</button>
            <button type="submit" disabled={saving} className="btn btn-primary">
              {saving ? 'Enregistrement…' : form.id_affectation ? 'Enregistrer' : 'Affecter'}
            </button>
          </div>
        </form>
        )}
      </Modal>
    </>
  );
}
