'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import AppLayout from '../../components/AppLayout';
import { Alerte, Champ, EnTetePage, Panneau } from '../../components/app/AppKit';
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

export default function NouveauChantierPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [values, setValues] = useState(VALEURS_VIDES);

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
      const res = await fetch('/api/chantiers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, nom: values.nature_travaux }),
      });
      const result = await res.json();
      if (!res.ok || !result.success) throw new Error(result.error?.message || 'Erreur lors de la création du chantier');
      router.push(`/chantiers/${result.data.id_chantier}`);
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
      setLoading(false);
    }
  };

  return (
    <AppLayout>
      <div className="max-w-4xl">
        <Link href="/chantiers" className="inline-flex items-center gap-1 mb-4 text-[15px] font-medium text-app-muted hover:text-app-text">
          <ChevronLeft className="w-4 h-4" aria-hidden="true" /> Chantiers
        </Link>

        <EnTetePage niveau="h1" titre="Nouveau chantier" description="Renseignez les informations du chantier. Seule la nature des travaux est obligatoire." />

        {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

        <form onSubmit={handleSubmit} className="space-y-6">
          <Panneau titre="Travaux">
            <div className="grid gap-5 sm:grid-cols-2">
              <Champ label="Nature des travaux *" htmlFor="nc-nature">
                <select id="nc-nature" value={values.nature_travaux} onChange={handleChange('nature_travaux')} className="select-neu" required>
                  <option value="">Sélectionner</option>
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
          </Panneau>

          <Panneau titre="Client">
            <div className="grid gap-5 sm:grid-cols-3">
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
          </Panneau>

          <Panneau titre="Lieu">
            <div className="grid gap-5 sm:grid-cols-3">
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
          </Panneau>

          <Panneau titre="Calendrier et budget">
            <div className="grid gap-5 sm:grid-cols-3">
              <Champ label="Date de début" htmlFor="nc-debut">
                <input id="nc-debut" type="date" value={values.date_debut} onChange={handleChange('date_debut')} className="input-neu" />
              </Champ>
              <Champ label="Fin prévue" htmlFor="nc-fin">
                <input id="nc-fin" type="date" value={values.date_fin_prevue} min={values.date_debut || undefined} onChange={handleChange('date_fin_prevue')} className="input-neu" />
              </Champ>
              <Champ label="Budget prévu" htmlFor="nc-budget">
                <input id="nc-budget" type="number" min="0" step="any" inputMode="decimal" value={values.budget_prevu} onChange={handleChange('budget_prevu')} className="input-neu" />
              </Champ>
            </div>
          </Panneau>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Link href="/chantiers" className="btn btn-soft">Annuler</Link>
            <button type="submit" disabled={loading} className="btn btn-primary">
              {loading ? 'Création…' : 'Créer le chantier'}
            </button>
          </div>
        </form>
      </div>
    </AppLayout>
  );
}
