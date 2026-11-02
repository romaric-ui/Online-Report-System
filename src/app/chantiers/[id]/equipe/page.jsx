'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { UserPlus, UserMinus, Users } from 'lucide-react';
import Modal from '../../../components/Modal';
import { Alerte, Champ, Chargement, EnTetePage, EtatVide, dateSaisie, useDroits } from '../../../components/app/AppKit';
import FormulaireOuvrier from '../../../components/ressources/FormulaireOuvrier';
import ChefsChantier from '../../../components/chantier/ChefsChantier';

const aujourdhui = () => dateSaisie(new Date());
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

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
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState({});
  const [showModal, setShowModal] = useState(false);
  // Dans le modal : création d'un ouvrier absent de la liste, puis retour à l'affectation
  const [creation, setCreation] = useState(false);
  const [form, setForm] = useState({ id_ouvrier: '', date_debut: aujourdhui(), role_chantier: '' });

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
    setForm({ id_ouvrier: '', date_debut: aujourdhui(), role_chantier: '' });
    setFormError('');
    setCreation(false);
    setShowModal(true);
  };

  const handleAffecter = async (e) => {
    e.preventDefault();
    if (!form.id_ouvrier) { setFormError('Sélectionnez un ouvrier.'); return; }
    if (!form.date_debut) { setFormError('La date de début est requise.'); return; }
    setSaving(true);
    setFormError('');
    try {
      const res = await fetch(`/api/chantiers/${id}/equipe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Erreur lors de l'affectation");
      setShowModal(false);
      fetchEquipe();
    } catch (err) {
      setFormError(err.message || 'Erreur inattendue');
    } finally {
      setSaving(false);
    }
  };

  const handleRetirer = async (ouvrier) => {
    if (!confirm(`Retirer ${ouvrier.prenom} ${ouvrier.nom} du chantier ?`)) return;
    setRemoving((prev) => ({ ...prev, [ouvrier.id_affectation]: true }));
    try {
      const res = await fetch(`/api/chantiers/${id}/equipe?id_affectation=${ouvrier.id_affectation}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors du retrait');
      fetchEquipe();
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setRemoving((prev) => ({ ...prev, [ouvrier.id_affectation]: false }));
    }
  };

  const affectesIds = new Set(equipe.map((o) => o.id_ouvrier));
  const disponibles = ouvriersDisponibles.filter((o) => !affectesIds.has(o.id_ouvrier));
  const boutonAffecter = affecter && (
    <button type="button" onClick={ouvrir} className="btn btn-primary"><UserPlus className="w-4 h-4" aria-hidden="true" /> Affecter un ouvrier</button>
  );

  return (
    <>
      <EnTetePage
        titre="Équipe"
        description={`${equipe.length} ouvrier${equipe.length > 1 ? 's' : ''} affecté${equipe.length > 1 ? 's' : ''} à ce chantier`}
        actions={boutonAffecter}
      />

      <ChefsChantier chantierId={id} />

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement de l'équipe…" />
      ) : equipe.length === 0 ? (
        <EtatVide icone={Users} titre="Aucun ouvrier affecté" texte="Affectez des ouvriers de votre entreprise pour suivre leur pointage sur ce chantier."
          action={boutonAffecter} />
      ) : (
        <ul className="rounded-xl border border-app-border bg-app-surface divide-y divide-app-border">
          {equipe.map((ouvrier) => (
            <li key={ouvrier.id_affectation} className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="flex items-center gap-4 min-w-0">
                <div aria-hidden="true" className="w-11 h-11 rounded-full bg-app-subtle border border-app-border flex items-center justify-center text-app-text font-semibold shrink-0">
                  {ouvrier.prenom?.charAt(0)}{ouvrier.nom?.charAt(0)}
                </div>
                <div className="min-w-0">
                  <p className="text-[17px] font-semibold text-app-text truncate">{ouvrier.prenom} {ouvrier.nom}</p>
                  <p className="text-[15px] text-app-muted">
                    {ouvrier.role_chantier || ouvrier.poste || 'Sans rôle précisé'} · depuis le {fmtDate(ouvrier.date_debut)}
                  </p>
                </div>
              </div>
              {affecter && <button
                type="button"
                onClick={() => handleRetirer(ouvrier)}
                disabled={removing[ouvrier.id_affectation]}
                className="btn btn-soft text-app-danger shrink-0"
              >
                <UserMinus className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">{removing[ouvrier.id_affectation] ? 'Retrait…' : 'Retirer'}</span>
                <span className="sr-only sm:hidden">Retirer {ouvrier.prenom} {ouvrier.nom}</span>
              </button>}
            </li>
          ))}
        </ul>
      )}

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={creation ? 'Nouvel ouvrier' : 'Affecter un ouvrier'}>
        {creer && creation ? (
          <FormulaireOuvrier onSaved={ouvrierCree} onCancel={() => setCreation(false)} />
        ) : (
        <form onSubmit={handleAffecter} className="space-y-4">
          <Alerte>{formError}</Alerte>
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
          <div className="grid gap-4 sm:grid-cols-2">
            <Champ label="Date de début *" htmlFor="e-debut">
              <input id="e-debut" type="date" value={form.date_debut} onChange={handleFormChange('date_debut')} className="input-neu" required />
            </Champ>
            <Champ label="Rôle sur ce chantier" htmlFor="e-role">
              <input id="e-role" value={form.role_chantier} onChange={handleFormChange('role_chantier')} placeholder="Ex. : maçon, manœuvre" className="input-neu" />
            </Champ>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn btn-soft">Annuler</button>
            <button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'Affectation…' : 'Affecter'}</button>
          </div>
        </form>
        )}
      </Modal>
    </>
  );
}
