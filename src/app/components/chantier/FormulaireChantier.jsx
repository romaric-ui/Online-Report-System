'use client';
// Formulaire d'un chantier : création dans le Modal global de AppLayout (voir NouveauChantier.jsx) et,
// avec la prop `chantier`, modification depuis l'en-tête du chantier (ActionsChantier.jsx). En
// modification : ni budget (onglet Budget) ni statut (actions dédiées), voir lib/chantier-statut.js.
import { useEffect, useMemo, useState } from 'react';
import { Alerte, Champ, dateSaisie } from '../app/AppKit';
import { PAYS_LIST } from '../../../../lib/countries';

const NATURES = [
  ['Bâtiment et logement', ['Construction neuve', 'Rénovation complète', 'Extension / Agrandissement', 'Surélévation', 'Réhabilitation', 'Démolition']],
  ['Travaux extérieurs', ['Terrassement', 'Aménagement paysager', 'Ravalement de façade', 'Réfection de toiture']],
  ['Génie civil et infrastructures', ['Voirie et Réseaux Divers (VRD)', 'Ouvrage d’art (pont, tunnel, barrage)', 'Assainissement', 'Adduction d’eau potable', 'Électrification']],
  ['Aménagement intérieur', ['Plomberie', 'Électricité', 'Climatisation / Ventilation', 'Menuiserie', 'Carrelage / Revêtement de sol', 'Peinture']],
  ['Industriel et spécialisé', ['Construction industrielle', 'Installation d’équipements', 'Sécurité incendie']],
];

const VALEURS_VIDES = {
  nature_travaux: '',
  description: '',
  reference: '',
  client_nom: '',
  client_telephone: '',
  client_email: '',
  adresse: '',
  ville: '',
  pays: '',
  date_debut: '',
  date_fin_prevue: '',
  budget_prevu: '',
};

const NATURES_CONNUES = NATURES.flatMap(([, options]) => options);

// Valeurs du formulaire pour un chantier existant (nom = nature des travaux, ou « Autre » + précision)
function valeursDe(chantier) {
  const v = (x) => (x === null || x === undefined ? '' : String(x));
  return {
    ...VALEURS_VIDES,
    nature_travaux: v(chantier.nom),
    description: v(chantier.description),
    reference: v(chantier.reference),
    client_nom: v(chantier.client_nom),
    client_telephone: v(chantier.client_telephone),
    client_email: v(chantier.client_email),
    adresse: v(chantier.adresse),
    ville: v(chantier.ville),
    pays: v(chantier.pays),
    date_debut: dateSaisie(chantier.date_debut),
    date_fin_prevue: dateSaisie(chantier.date_fin_prevue),
  };
}

function Section({ titre, children }) {
  return (
    <fieldset className="space-y-4">
      <legend className="font-data text-[12px] font-medium uppercase tracking-[0.08em] text-app-muted mb-3">{titre}</legend>
      {children}
    </fieldset>
  );
}

/**
 * @param {(numero: number) => void} onSaved - numéro du chantier dans l'entreprise (adresse /chantiers/<numero>)
 * @param {() => void} onCancel
 * @param {(modifie: boolean) => void} [onModifie]
 * @param {object} [chantier] chantier à modifier (sinon : création)
 */
export default function FormulaireChantier({ onSaved, onCancel, onModifie, chantier }) {
  const enModification = Boolean(chantier);
  const initiales = useMemo(() => (chantier ? valeursDe(chantier) : VALEURS_VIDES), [chantier]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [values, setValues] = useState(initiales);

  useEffect(() => {
    onModifie?.(Object.keys(values).some((k) => String(values[k]).trim() !== String(initiales[k]).trim()));
  }, [values, initiales, onModifie]);

  const handleChange = (field) => (e) => setValues((prev) => ({ ...prev, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!values.nature_travaux) {
      setError('La nature des travaux est requise.');
      return;
    }
    if (values.nature_travaux === 'Autre' && !values.description.trim()) {
      setError('Précisez la nature des travaux.');
      return;
    }
    if (values.date_debut && values.date_fin_prevue && values.date_fin_prevue < values.date_debut) {
      setError('La date de fin doit être postérieure ou égale à la date de début.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const { nature_travaux, budget_prevu, ...autres } = values;
      const res = await fetch(enModification ? `/api/chantiers/${chantier.numero}` : '/api/chantiers', {
        method: enModification ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(enModification ? { ...autres, nom: nature_travaux } : { ...values, nom: nature_travaux }),
      });
      const result = await res.json();
      if (!res.ok || !result.success) {
        throw new Error(result.error?.message || (enModification ? 'Erreur lors de la modification' : 'Erreur lors de la création du chantier'));
      }
      onModifie?.(false);
      onSaved(enModification ? chantier.numero : result.data.numero);
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-7">
      <p className="text-[15px] text-app-muted">
        {enModification
          ? 'Chaque modification est gardée dans l’historique du chantier, avec son auteur. Le budget se gère dans l’onglet Budget, le statut par le bouton Statut.'
          : 'Seule la nature des travaux est obligatoire. Le reste peut être complété plus tard.'}
      </p>

      <Section titre="Travaux">
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ label="Nature des travaux *" htmlFor="nc-nature">
            <select id="nc-nature" value={values.nature_travaux} onChange={handleChange('nature_travaux')} className="select-neu" required>
              <option value="">Sélectionner</option>
              {/* Ancien chantier dont le nom n'est pas dans la liste : on le garde tel quel */}
              {enModification && initiales.nature_travaux && initiales.nature_travaux !== 'Autre'
                && !NATURES_CONNUES.includes(initiales.nature_travaux) && (
                <option value={initiales.nature_travaux}>{initiales.nature_travaux}</option>
              )}
              {NATURES.map(([groupe, options]) => (
                <optgroup key={groupe} label={groupe}>
                  {options.map((o) => <option key={o}>{o}</option>)}
                </optgroup>
              ))}
              <option value="Autre">Autre</option>
            </select>
          </Champ>
          <Champ label="Référence" htmlFor="nc-ref" aide="Votre numéro interne, par exemple CH-2026-014.">
            <input id="nc-ref" value={values.reference} onChange={handleChange('reference')} className="input-neu" />
          </Champ>
          {values.nature_travaux === 'Autre' && (
            <Champ label="Précisez la nature des travaux *" htmlFor="nc-desc" className="sm:col-span-2">
              <textarea id="nc-desc" value={values.description} onChange={handleChange('description')} rows={3} className="textarea-neu" placeholder="Décrivez les travaux" required />
            </Champ>
          )}
        </div>
      </Section>

      <Section titre="Client">
        <div className="grid gap-4 sm:grid-cols-3">
          <Champ label="Nom du client" htmlFor="nc-client">
            <input id="nc-client" value={values.client_nom} onChange={handleChange('client_nom')} className="input-neu" />
          </Champ>
          <Champ label="Téléphone" htmlFor="nc-tel">
            <input id="nc-tel" type="tel" value={values.client_telephone} onChange={handleChange('client_telephone')} className="input-neu" />
          </Champ>
          <Champ label="Email" htmlFor="nc-email">
            <input id="nc-email" type="email" value={values.client_email} onChange={handleChange('client_email')} className="input-neu" />
          </Champ>
        </div>
      </Section>

      <Section titre="Lieu">
        <div className="grid gap-4 sm:grid-cols-3">
          <Champ label="Adresse" htmlFor="nc-adresse" className="sm:col-span-3">
            <input id="nc-adresse" value={values.adresse} onChange={handleChange('adresse')} className="input-neu" />
          </Champ>
          <Champ label="Ville" htmlFor="nc-ville">
            <input id="nc-ville" value={values.ville} onChange={handleChange('ville')} className="input-neu" />
          </Champ>
          <Champ label="Pays" htmlFor="nc-pays" className="sm:col-span-2">
            <select id="nc-pays" value={values.pays} onChange={handleChange('pays')} className="select-neu">
              <option value="">Sélectionner un pays</option>
              {PAYS_LIST.map(({ code, nom }) => <option key={code} value={nom}>{nom}</option>)}
            </select>
          </Champ>
        </div>
      </Section>

      <Section titre={enModification ? 'Calendrier' : 'Calendrier et budget'}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Champ label="Date de début" htmlFor="nc-debut">
            <input id="nc-debut" type="date" value={values.date_debut} onChange={handleChange('date_debut')} className="input-neu" />
          </Champ>
          <Champ label="Fin prévue" htmlFor="nc-fin">
            <input id="nc-fin" type="date" value={values.date_fin_prevue} min={values.date_debut || undefined} onChange={handleChange('date_fin_prevue')} className="input-neu" />
          </Champ>
          {!enModification && (
            <Champ label="Budget prévu" htmlFor="nc-budget">
              <input id="nc-budget" type="number" min="0" step="any" inputMode="decimal" value={values.budget_prevu} onChange={handleChange('budget_prevu')} className="input-neu" />
            </Champ>
          )}
        </div>
      </Section>

      <Alerte>{error}</Alerte>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className="btn btn-soft">Annuler</button>
        <button type="submit" disabled={loading} className="btn btn-primary">
          {enModification ? (loading ? 'Enregistrement…' : 'Enregistrer') : (loading ? 'Création…' : 'Créer le chantier')}
        </button>
      </div>
    </form>
  );
}
