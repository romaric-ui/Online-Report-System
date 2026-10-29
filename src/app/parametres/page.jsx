'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import AppLayout from '../components/AppLayout';
import FenetreAbonnement from '../components/app/FenetreAbonnement';
import { Alerte, Champ, Chargement, EnTetePage, Panneau, useDroits } from '../components/app/AppKit';
import { Upload, Save, Loader2, CheckCircle2, Building2, Lock, Zap } from 'lucide-react';

const COULEUR_DEFAUT = '#2563eb';

const AVANTAGES_PRO = [
  'Logo personnalisé sur tous les rapports',
  'Modèles de rapports professionnels BTP',
  'Polices et mise en page avancées',
  'Rapports illimités',
  'Assistance prioritaire',
];

const FONCTIONS_PRO = [
  { label: 'Logo personnalisé', desc: 'Votre logo sur tous les rapports' },
  { label: 'Modèles de rapports', desc: 'Des mises en page professionnelles prêtes à l’emploi' },
  { label: 'Polices personnalisées', desc: 'La typographie de votre choix' },
  { label: 'Mise en page avancée', desc: 'L’ordre des sections de vos rapports' },
];

export default function ParametresPage() {
  const { data: session, status } = useSession();
  const isParticulier = !session?.user?.entrepriseId;
  // Seul l'admin d'entreprise enregistre (PUT /api/parametres) ; les particuliers n'ont pas encore de réglages stockés
  const modifiable = useDroits()('gererEntreprise');

  const [form, setForm] = useState({
    nom: '', logo_url: '', couleur_principale: COULEUR_DEFAUT,
    pied_page_rapport: '', adresse: '', telephone: '',
    email_contact: '', site_web: '',
  });
  const [loading, setLoading]     = useState(true);
  const [saving, setSaving]       = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saved, setSaved]         = useState(false);
  const [error, setError]         = useState('');
  const [showPaywall, setShowPaywall] = useState(false);

  useEffect(() => {
    if (status !== 'authenticated') return;
    const fetchParametres = async () => {
      try {
        if (!session?.user?.entrepriseId) {
          // Compte particulier : réglages lus dans le profil
          const res = await fetch('/api/profil');
          const json = await res.json();
          if (json.success && json.data) {
            setForm((prev) => ({
              ...prev,
              nom: `${json.data.prenom} ${json.data.nom}`,
              couleur_principale: json.data.couleur_rapport || COULEUR_DEFAUT,
              pied_page_rapport: json.data.pied_page_rapport || '',
            }));
          }
        } else {
          const res = await fetch('/api/parametres');
          const json = await res.json();
          if (json.success && json.data) setForm((prev) => ({ ...prev, ...json.data }));
        }
      } catch {
        setError('Impossible de charger les paramètres.');
      } finally {
        setLoading(false);
      }
    };
    fetchParametres();
  }, [status, session?.user?.entrepriseId]);

  const handleSave = async (e) => {
    e?.preventDefault();
    setSaving(true); setError(''); setSaved(false);
    try {
      const res = await fetch('/api/parametres', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || 'Erreur lors de l’enregistrement');
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('logo', file);
      const res = await fetch('/api/uploads/logo', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message || 'Erreur lors de l’envoi du logo');
      setForm((prev) => ({ ...prev, logo_url: json.data.logo_url }));
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));
  const couleur = form.couleur_principale || COULEUR_DEFAUT;

  if (loading) {
    return <AppLayout><Chargement texte="Chargement des paramètres…" /></AppLayout>;
  }

  return (
    <AppLayout>
      <form onSubmit={modifiable ? handleSave : (e) => e.preventDefault()} className="max-w-3xl">
        <EnTetePage
          niveau="h1"
          titre="Paramètres"
          description={isParticulier ? 'Personnalisez vos rapports d’inspection.' : 'L’identité de votre entreprise et l’apparence de vos rapports PDF.'}
          actions={modifiable && (
            <button type="submit" disabled={saving} className="btn btn-primary">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : saved ? <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> : <Save className="w-4 h-4" aria-hidden="true" />}
              {saving ? 'Enregistrement…' : saved ? 'Enregistré' : 'Enregistrer'}
            </button>
          )}
        />

        <div className="space-y-6">
          <Alerte>{error}</Alerte>
          {saved && <Alerte ton="succes">Paramètres enregistrés.</Alerte>}
          {!modifiable && !isParticulier && (
            <Alerte ton="info">Seul l’administrateur de l’entreprise peut modifier ces paramètres.</Alerte>
          )}

          {/* Bannière plan gratuit (particuliers) */}
          {isParticulier && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-app-border bg-app-accent-soft px-5 py-4">
              <div className="flex items-start gap-3">
                <Zap className="w-5 h-5 shrink-0 mt-0.5 text-app-accent-text" aria-hidden="true" />
                <div>
                  <p className="text-[15px] font-semibold text-app-text">Plan gratuit</p>
                  <p className="text-[14px] text-app-muted">Passez au Pro pour ajouter votre logo, choisir un modèle et personnaliser vos rapports.</p>
                </div>
              </div>
              <button type="button" onClick={() => setShowPaywall(true)} className="btn btn-primary shrink-0">Passer au Pro</button>
            </div>
          )}

          <fieldset disabled={!modifiable} className="space-y-6 min-w-0">
          {isParticulier ? (
            <Panneau titre="Informations personnelles">
              <Champ label="Nom affiché dans les rapports" htmlFor="pa-nom" aide="Modifiable depuis votre profil.">
                <input id="pa-nom" type="text" value={form.nom || ''} onChange={set('nom')} className="input-neu" placeholder="Votre nom complet" />
              </Champ>
            </Panneau>
          ) : (
            <Panneau titre="Identité de l’entreprise">
              <div className="space-y-5">
                <Champ label="Nom de l’entreprise" htmlFor="pa-nom" aide="Affiché dans l’en-tête des rapports PDF.">
                  <input id="pa-nom" type="text" value={form.nom || ''} onChange={set('nom')} className="input-neu" />
                </Champ>

                <div>
                  <p className="input-neu-label">Logo</p>
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="w-28 h-16 rounded-lg border border-app-border bg-white flex items-center justify-center overflow-hidden">
                      {form.logo_url
                        ? <img src={form.logo_url} alt="Logo de l’entreprise" className="max-w-full max-h-full object-contain" />
                        : <Building2 className="w-7 h-7 text-ardoise-500" aria-hidden="true" />}
                    </div>
                    <div>
                      <label className="btn btn-soft cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-app-accent">
                        {uploading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Upload className="w-4 h-4" aria-hidden="true" />}
                        {uploading ? 'Envoi…' : form.logo_url ? 'Changer le logo' : 'Choisir un logo'}
                        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoUpload} className="sr-only" />
                      </label>
                      <p className="mt-1 text-[13px] text-app-faint">PNG, JPG ou WebP, 2 Mo maximum.</p>
                    </div>
                    {form.logo_url && (
                      <button type="button" onClick={() => setForm((p) => ({ ...p, logo_url: '' }))} className="text-[14px] font-semibold text-app-danger hover:underline">
                        Retirer le logo
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Champ label="Adresse" htmlFor="pa-adresse">
                    <input id="pa-adresse" type="text" value={form.adresse || ''} onChange={set('adresse')} className="input-neu" />
                  </Champ>
                  <Champ label="Téléphone" htmlFor="pa-tel">
                    <input id="pa-tel" type="tel" value={form.telephone || ''} onChange={set('telephone')} className="input-neu" placeholder="+229 XX XX XX XX" />
                  </Champ>
                  <Champ label="Email de contact" htmlFor="pa-email">
                    <input id="pa-email" type="email" value={form.email_contact || ''} onChange={set('email_contact')} className="input-neu" placeholder="contact@monentreprise.com" />
                  </Champ>
                  <Champ label="Site web" htmlFor="pa-site">
                    <input id="pa-site" type="text" value={form.site_web || ''} onChange={set('site_web')} className="input-neu" placeholder="https://monentreprise.com" />
                  </Champ>
                </div>
              </div>
            </Panneau>
          )}

          <Panneau titre="Rapports PDF">
            <div className="space-y-5">
              <div>
                <label htmlFor="pa-couleur-texte" className="input-neu-label">Couleur des rapports</label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="color"
                    value={couleur}
                    onChange={set('couleur_principale')}
                    aria-label="Choisir la couleur dans la palette"
                    className="w-12 h-11 rounded-lg border border-app-border bg-app-surface cursor-pointer"
                  />
                  <input id="pa-couleur-texte" type="text" value={couleur} onChange={set('couleur_principale')} className="input-neu w-36 font-data" placeholder={COULEUR_DEFAUT} />
                </div>
                <p className="mt-1 text-[13px] text-app-faint">Utilisée pour l’en-tête de vos rapports, pas pour l’application.</p>
              </div>

              <Champ label="Pied de page des rapports" htmlFor="pa-pied">
                <input id="pa-pied" type="text" value={form.pied_page_rapport || ''} onChange={set('pied_page_rapport')} className="input-neu" placeholder="Par exemple : Mon bureau BTP, document confidentiel" />
              </Champ>

              {/* Aperçu : reproduit l'en-tête du PDF, donc la couleur choisie et du texte blanc, comme sur le document */}
              <div>
                <p className="input-neu-label">Aperçu de l’en-tête</p>
                <div className="rounded-lg overflow-hidden border border-app-border">
                  <div className="p-4 text-white" style={{ background: couleur }}>
                    <div className="flex items-center gap-3">
                      {form.logo_url && <img src={form.logo_url} alt="" className="h-8 object-contain" />}
                      <div>
                        <p className="font-bold text-[14px]">RAPPORT D’INSPECTION BTP</p>
                        <p className="text-[13px] opacity-90">{form.nom || 'Votre nom'}</p>
                      </div>
                    </div>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between gap-4 bg-app-subtle text-[13px] text-app-muted">
                    <span className="truncate">{form.pied_page_rapport || `${form.nom || 'Mon bureau'}, rapport d’inspection`}</span>
                    <span className="font-data shrink-0">Page 1 / N</span>
                  </div>
                </div>
              </div>
            </div>
          </Panneau>
          </fieldset>

          {/* Fonctions Pro verrouillées (particuliers) */}
          {isParticulier && (
            <section className="rounded-xl border border-dashed border-app-border-strong bg-app-surface p-5 space-y-4">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-app-text">
                <Lock className="w-4 h-4 text-app-faint" aria-hidden="true" /> Fonctions du plan Pro
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2">
                {FONCTIONS_PRO.map(({ label, desc }) => (
                  <li key={label} className="flex items-start gap-3 rounded-lg border border-app-border bg-app-subtle p-4">
                    <Lock className="w-4 h-4 shrink-0 mt-0.5 text-app-faint" aria-hidden="true" />
                    <div>
                      <p className="text-[15px] font-semibold text-app-text">{label}</p>
                      <p className="text-[14px] text-app-muted">{desc}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => setShowPaywall(true)} className="btn btn-primary w-full">
                Débloquer le plan Pro, 9&nbsp;€ par mois
              </button>
            </section>
          )}
        </div>
      </form>

      <FenetreAbonnement
        isOpen={showPaywall}
        onClose={() => setShowPaywall(false)}
        intro="Débloquez la personnalisation complète de vos rapports."
        avantages={AVANTAGES_PRO}
      />
    </AppLayout>
  );
}
