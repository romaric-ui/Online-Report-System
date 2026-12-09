'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { Plus, BookOpen, Sun, Cloud, CloudRain, CloudLightning, Wind, User, Pencil } from 'lucide-react';
import Modal from '../../../components/Modal';
import { Alerte, Champ, Chargement, EnTetePage, EtatVide, useDroits, useFenetreSaisie, dateSaisie } from '../../../components/app/AppKit';
import { METEOS } from '../../../../../lib/journal-chantier';

// Libellé et icône de chaque météo acceptée par l'API (METEOS)
const AFFICHAGE_METEO = {
  ensoleille: { label: 'Ensoleillé', Icone: Sun },
  nuageux:    { label: 'Nuageux',    Icone: Cloud },
  pluie:      { label: 'Pluie',      Icone: CloudRain },
  orage:      { label: 'Orage',      Icone: CloudLightning },
  vent_fort:  { label: 'Vent fort',  Icone: Wind },
};
const METEO_OPTIONS = METEOS.map((value) => ({ value, ...AFFICHAGE_METEO[value] }));

const CHAMPS = ['resume', 'travaux_realises', 'problemes', 'decisions', 'observations'];

const FORM_VIDE = () => ({
  date_journal: dateSaisie(new Date()),
  meteo: 'ensoleille',
  resume: '',
  travaux_realises: '',
  problemes: '',
  decisions: '',
  observations: '',
});

// Formulaire prérempli avec une entrée existante, pour la compléter
const formDepuis = (journal) => ({
  date_journal: dateSaisie(journal.date_journal),
  meteo: journal.meteo || 'ensoleille',
  ...Object.fromEntries(CHAMPS.map((c) => [c, journal[c] || ''])),
});

const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function Bloc({ titre, texte }) {
  if (!texte) return null;
  return (
    <div>
      <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-app-faint">{titre}</p>
      <p className="mt-1 text-[15px] text-app-text whitespace-pre-line leading-relaxed">{texte}</p>
    </div>
  );
}

export default function ChantierJournalPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  const gerer = useDroits()('tenirJournal');
  const [journals, setJournals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const fenetre = useFenetreSaisie();
  const [edition, setEdition] = useState(null);
  const [form, setForm] = useState(FORM_VIDE);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadJournals = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch(`/api/chantiers/${id}/journal`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger le journal');
      setJournals(json.data || []);
    } catch (err) {
      setLoadError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { loadJournals(); }, [loadJournals]);

  const handleChange = (field) => (event) => {
    fenetre.onModifie(true);
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const modifier = (journal) => { setEdition(journal.id_journal); setForm(formDepuis(journal)); setError(''); fenetre.ouvrir(); };

  // Une entrée par jour : si celle d'aujourd'hui existe, on la complète au lieu d'en créer une autre
  const ouvrir = () => {
    const duJour = journals.find((j) => dateSaisie(j.date_journal) === dateSaisie(new Date()));
    if (duJour) { modifier(duJour); return; }
    setEdition(null);
    setForm(FORM_VIDE());
    setError('');
    fenetre.ouvrir();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await fetch(edition ? `/api/chantiers/${id}/journal/${edition}` : `/api/chantiers/${id}/journal`, {
        method: edition ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de l’enregistrement du journal');
      fenetre.terminer();
      loadJournals();
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <EnTetePage
        titre="Journal de chantier"
        description="Une entrée par jour : météo, travaux réalisés, problèmes et décisions."
        actions={gerer && <button type="button" onClick={ouvrir} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Nouvelle entrée</button>}
      />

      {loadError && <div className="mb-5"><Alerte>{loadError}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement du journal…" />
      ) : journals.length === 0 ? (
        <EtatVide icone={BookOpen} titre="Le journal est vide" texte="Ajoutez la première entrée pour garder la trace de la journée."
          action={gerer && <button type="button" onClick={ouvrir} className="btn btn-primary"><Plus className="w-4 h-4" aria-hidden="true" /> Nouvelle entrée</button>} />
      ) : (
        <ol className="space-y-4">
          {journals.map((journal) => {
            const meteo = AFFICHAGE_METEO[journal.meteo];
            const Icone = meteo?.Icone || Cloud;
            return (
              <li key={journal.id_journal} className="rounded-xl border border-app-border bg-app-surface">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-app-border">
                  <div>
                    <p className="text-[17px] font-semibold text-app-text first-letter:uppercase">{fmtDate(journal.date_journal)}</p>
                    <p className="mt-0.5 inline-flex items-center gap-1.5 text-[15px] text-app-muted">
                      <Icone className="w-4 h-4 text-app-faint" aria-hidden="true" /> {meteo?.label || journal.meteo}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="inline-flex items-center gap-2 text-[15px] text-app-muted">
                      <User className="w-4 h-4 text-app-faint" aria-hidden="true" />
                      {`${journal.redacteur_prenom || 'Utilisateur'} ${journal.redacteur_nom || ''}`.trim()}
                    </p>
                    {gerer && (
                      <button type="button" onClick={() => modifier(journal)} className="btn btn-soft">
                        <Pencil className="w-4 h-4" aria-hidden="true" /> Compléter
                      </button>
                    )}
                  </div>
                </div>
                <div className="px-5 py-4 grid gap-4 md:grid-cols-2">
                  <Bloc titre="Résumé" texte={journal.resume} />
                  <Bloc titre="Travaux réalisés" texte={journal.travaux_realises} />
                  <Bloc titre="Problèmes" texte={journal.problemes} />
                  <Bloc titre="Décisions" texte={journal.decisions} />
                  <Bloc titre="Observations" texte={journal.observations} />
                  {!journal.resume && !journal.travaux_realises && !journal.problemes && !journal.decisions && !journal.observations && (
                    <p className="text-[15px] text-app-faint">Aucun détail saisi.</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <Modal isOpen={gerer && fenetre.ouvert} onClose={fenetre.fermer} title={edition ? 'Compléter le journal' : 'Nouvelle entrée du journal'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Alerte>{error}</Alerte>
          <div className="grid gap-4 sm:grid-cols-2">
            <Champ label="Date" htmlFor="j-date">
              <input id="j-date" type="date" value={form.date_journal} max={dateSaisie(new Date())} onChange={handleChange('date_journal')} className="input-neu" required />
            </Champ>
            <Champ label="Météo" htmlFor="j-meteo">
              <select id="j-meteo" value={form.meteo} onChange={handleChange('meteo')} className="select-neu">
                {METEO_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Champ>
          </div>
          <Champ label="Résumé" htmlFor="j-resume">
            <input id="j-resume" value={form.resume} onChange={handleChange('resume')} className="input-neu" placeholder="La journée en une phrase" />
          </Champ>
          <div className="grid gap-4 sm:grid-cols-2">
            <Champ label="Travaux réalisés" htmlFor="j-travaux">
              <textarea id="j-travaux" value={form.travaux_realises} onChange={handleChange('travaux_realises')} rows={3} className="textarea-neu" />
            </Champ>
            <Champ label="Problèmes" htmlFor="j-pb">
              <textarea id="j-pb" value={form.problemes} onChange={handleChange('problemes')} rows={3} className="textarea-neu" />
            </Champ>
            <Champ label="Décisions" htmlFor="j-dec">
              <textarea id="j-dec" value={form.decisions} onChange={handleChange('decisions')} rows={3} className="textarea-neu" />
            </Champ>
            <Champ label="Observations" htmlFor="j-obs">
              <textarea id="j-obs" value={form.observations} onChange={handleChange('observations')} rows={3} className="textarea-neu" />
            </Champ>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={fenetre.fermer} className="btn btn-soft">Annuler</button>
            <button type="submit" disabled={saving} className="btn btn-primary">
              {saving ? 'Enregistrement…' : edition ? 'Enregistrer' : 'Ajouter au journal'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
