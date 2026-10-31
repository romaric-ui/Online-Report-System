'use client';
import { useEffect, useRef, useState } from 'react';
import { signOut, useSession } from 'next-auth/react';
import { Check, Upload, Building2, Camera, Loader2 } from 'lucide-react';
import AppLayout from '../components/AppLayout';
import { Alerte, Champ, Chargement, EnTetePage, Panneau, useDroits } from '../components/app/AppKit';
import { AIDE_MOT_DE_PASSE, ChampMotDePasse, erreurMotDePasse } from '../components/auth/AuthKit';

export default function ProfilPage() {
  const { data: session, status } = useSession();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [toast, setToast] = useState(null);

  const [form, setForm] = useState({
    prenom: '',
    nom: '',
    telephone: '',
    entreprise_nom: '',
    entreprise_adresse: '',
    entreprise_email_contact: '',
    entreprise_pays: '',
    entreprise_telephone: '',
  });

  const [avatarUrl, setAvatarUrl] = useState(null);
  const avatarInputRef = useRef(null);
  const [logoUrl, setLogoUrl] = useState(null);

  const [pwd, setPwd] = useState({ ancien: '', nouveau: '', confirmer: '' });
  const [pwdError, setPwdError] = useState('');

  const peut = useDroits();
  const isAdmin = Boolean(session?.user?.entrepriseId) && peut('gererEntreprise');

  // Initiales calculées depuis le formulaire (mises à jour en temps réel)
  const initials = [form.prenom[0], form.nom[0]].filter(Boolean).join('').toUpperCase() || 'U';

  const showToast = (message, type = 'succes') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    if (status !== 'authenticated') return;
    const fetchProfil = async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/profil');
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error || 'Erreur');
        const d = json.data;
        setForm({
          prenom: d.prenom || '',
          nom: d.nom || '',
          telephone: d.telephone || '',
          entreprise_nom: d.entreprise_nom || '',
          entreprise_adresse: d.entreprise_adresse || '',
          entreprise_email_contact: d.entreprise_email_contact || '',
          entreprise_pays: d.entreprise_pays || '',
          entreprise_telephone: d.entreprise_telephone || '',
        });
        if (d.photo_url) setAvatarUrl(d.photo_url);
        if (d.entreprise_logo_url) setLogoUrl(d.entreprise_logo_url);
      } catch {
        showToast('Erreur lors du chargement du profil', 'erreur');
      } finally {
        setLoading(false);
      }
    };
    fetchProfil();
  }, [status]);

  const handleChange = (e) => setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  // Envoi de l'avatar dès la sélection du fichier
  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingAvatar(true);
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      const res = await fetch('/api/uploads/avatar', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Erreur lors de l’envoi');
      setAvatarUrl(json.photo_url);
      try { localStorage.setItem('userAvatarUrl', json.photo_url); } catch { /* stockage indisponible */ }
      window.dispatchEvent(new CustomEvent('avatarUpdated', { detail: json.photo_url }));
      showToast('Photo de profil mise à jour');
    } catch (err) {
      showToast(err.message || 'Erreur lors de l’envoi', 'erreur');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  // Logo de l'entreprise : enregistré dès la sélection (même route que la page Paramètres)
  const handleLogoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append('logo', file);
      const res = await fetch('/api/uploads/logo', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de l’envoi du logo');
      setLogoUrl(json.data.logo_url);
      showToast('Logo de l’entreprise mis à jour');
    } catch (err) {
      showToast(err.message || 'Erreur lors de l’envoi du logo', 'erreur');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/profil', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        // Les champs de l'entreprise ne partent que pour son administrateur (l'API refuse sinon)
        body: JSON.stringify(isAdmin
          ? form
          : { prenom: form.prenom, nom: form.nom, telephone: form.telephone }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Erreur');
      showToast('Profil mis à jour');
    } catch (err) {
      showToast(err.message || 'Erreur lors de l’enregistrement', 'erreur');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPwdError('');
    if (!pwd.ancien || !pwd.nouveau || !pwd.confirmer) { setPwdError('Tous les champs sont requis.'); return; }
    const regle = erreurMotDePasse(pwd.nouveau);
    if (regle) { setPwdError(regle); return; }
    if (pwd.nouveau !== pwd.confirmer) { setPwdError('Le nouveau mot de passe et la confirmation ne correspondent pas.'); return; }

    setSavingPwd(true);
    try {
      const res = await fetch('/api/profil', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ changerMotDePasse: true, ancien_mot_de_passe: pwd.ancien, nouveau_mot_de_passe: pwd.nouveau }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Erreur');
      // Toutes les sessions ouvertes avec l'ancien mot de passe sont révoquées, celle-ci comprise
      setPwd({ ancien: '', nouveau: '', confirmer: '' });
      signOut({ callbackUrl: '/?error=PASSWORD_CHANGED' });
    } catch (err) {
      setPwdError(err.message || 'Erreur lors du changement de mot de passe');
    } finally {
      setSavingPwd(false);
    }
  };

  const confirmationDifferente = pwd.confirmer.length > 0 && pwd.confirmer !== pwd.nouveau;

  if (loading) {
    return <AppLayout><Chargement texte="Chargement du profil…" /></AppLayout>;
  }

  return (
    <AppLayout>
      <div className="max-w-3xl space-y-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          <EnTetePage
            niveau="h1"
            titre="Mon profil"
            description="Vos informations personnelles et celles de l’entreprise."
            actions={(
              <button type="submit" disabled={saving} className="btn btn-primary">
                <Check className="w-4 h-4" aria-hidden="true" />
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            )}
          />

          <Panneau titre="Informations personnelles">
            {/* Avatar */}
            <div className="flex flex-wrap items-center gap-5 pb-5 mb-5 border-b border-app-border">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploadingAvatar}
                aria-label="Changer la photo de profil"
                className="group relative w-20 h-20 shrink-0 rounded-full overflow-hidden border border-app-border bg-app-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-accent"
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <span className="w-full h-full flex items-center justify-center font-data text-2xl font-semibold text-app-text">{initials}</span>
                )}
                <span className="absolute inset-0 flex items-center justify-center bg-nuit/50 text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
                  {uploadingAvatar ? <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" /> : <Camera className="w-6 h-6" aria-hidden="true" />}
                </span>
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarChange}
                className="hidden"
                tabIndex={-1}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[17px] font-semibold text-app-text">{form.prenom} {form.nom}</p>
                <p className="font-data text-[13px] text-app-muted truncate">{session?.user?.email}</p>
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  className="mt-2 text-[14px] font-semibold text-app-accent-text hover:underline"
                >
                  {uploadingAvatar ? 'Envoi…' : 'Changer la photo'}
                </button>
                <p className="text-[13px] text-app-faint">JPG, PNG ou WebP, 5 Mo maximum.</p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Champ label="Prénom *" htmlFor="pr-prenom">
                <input id="pr-prenom" name="prenom" value={form.prenom} onChange={handleChange} required autoComplete="given-name" className="input-neu" />
              </Champ>
              <Champ label="Nom *" htmlFor="pr-nom">
                <input id="pr-nom" name="nom" value={form.nom} onChange={handleChange} required autoComplete="family-name" className="input-neu" />
              </Champ>
              <Champ label="Téléphone mobile" htmlFor="pr-tel" className="sm:col-span-2">
                <input id="pr-tel" name="telephone" type="tel" value={form.telephone} onChange={handleChange} autoComplete="tel" className="input-neu" placeholder="+229 00 00 00 00" />
              </Champ>
            </div>
          </Panneau>

          {isAdmin && (
            <Panneau titre="Mon entreprise">
              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="w-20 h-20 shrink-0 rounded-lg border border-app-border bg-white flex items-center justify-center overflow-hidden p-1">
                    {logoUrl
                      ? <img src={logoUrl} alt="Logo de l’entreprise" className="max-w-full max-h-full object-contain" />
                      : <Building2 className="w-8 h-8 text-ardoise-500" aria-hidden="true" />}
                  </div>
                  <div>
                    <label className="btn btn-soft cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-app-accent">
                      {uploadingLogo ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Upload className="w-4 h-4" aria-hidden="true" />}
                      {uploadingLogo ? 'Envoi…' : logoUrl ? 'Changer le logo' : 'Choisir un logo'}
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoChange} disabled={uploadingLogo} className="sr-only" />
                    </label>
                    <p className="mt-1 text-[13px] text-app-faint">PNG, JPG ou WebP, 2 Mo maximum. Enregistré dès la sélection.</p>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Champ label="Nom de l’entreprise" htmlFor="pr-ent-nom" className="sm:col-span-2">
                    <input id="pr-ent-nom" name="entreprise_nom" value={form.entreprise_nom} onChange={handleChange} className="input-neu" />
                  </Champ>
                  <Champ label="Adresse" htmlFor="pr-ent-adresse" className="sm:col-span-2">
                    <textarea id="pr-ent-adresse" name="entreprise_adresse" value={form.entreprise_adresse} onChange={handleChange} rows={2} className="textarea-neu" />
                  </Champ>
                  <Champ label="Email de contact" htmlFor="pr-ent-email">
                    <input id="pr-ent-email" name="entreprise_email_contact" type="email" value={form.entreprise_email_contact} onChange={handleChange} className="input-neu" placeholder="contact@entreprise.com" />
                  </Champ>
                  <Champ label="Pays" htmlFor="pr-ent-pays">
                    <input id="pr-ent-pays" name="entreprise_pays" value={form.entreprise_pays} onChange={handleChange} className="input-neu" />
                  </Champ>
                  <Champ label="Téléphone du bureau" htmlFor="pr-ent-tel">
                    <input id="pr-ent-tel" name="entreprise_telephone" type="tel" value={form.entreprise_telephone} onChange={handleChange} className="input-neu" placeholder="+229 00 00 00 00" />
                  </Champ>
                </div>
              </div>
            </Panneau>
          )}
        </form>

        {/* Mot de passe : formulaire séparé */}
        {session?.user?.isGoogleUser ? (
          <Panneau>
            <p className="flex items-center gap-3 text-[15px] text-app-muted">
              <img src="https://www.google.com/favicon.ico" alt="" className="w-5 h-5 shrink-0" />
              <span>Vous êtes connecté avec <span className="font-semibold text-app-text">Google</span> : votre mot de passe est géré par Google.</span>
            </p>
          </Panneau>
        ) : (
          <form onSubmit={handlePasswordSubmit}>
            <Panneau
              titre="Modifier mon mot de passe"
              action={(
                <button type="submit" disabled={savingPwd} className="btn btn-primary">
                  <Check className="w-4 h-4" aria-hidden="true" />
                  {savingPwd ? 'Modification…' : 'Modifier'}
                </button>
              )}
            >
              <div className="space-y-4">
                <Alerte>{pwdError}</Alerte>
                <ChampMotDePasse
                  id="pr-mdp-actuel"
                  label="Mot de passe actuel"
                  value={pwd.ancien}
                  onChange={(e) => setPwd((p) => ({ ...p, ancien: e.target.value }))}
                  autoComplete="current-password"
                />
                <ChampMotDePasse
                  id="pr-mdp-nouveau"
                  label="Nouveau mot de passe"
                  value={pwd.nouveau}
                  onChange={(e) => setPwd((p) => ({ ...p, nouveau: e.target.value }))}
                  aide={AIDE_MOT_DE_PASSE}
                  jauge
                  autoComplete="new-password"
                />
                <ChampMotDePasse
                  id="pr-mdp-confirmer"
                  label="Confirmer le nouveau mot de passe"
                  value={pwd.confirmer}
                  onChange={(e) => setPwd((p) => ({ ...p, confirmer: e.target.value }))}
                  erreur={confirmationDifferente ? 'Les mots de passe ne correspondent pas.' : undefined}
                  autoComplete="new-password"
                />
              </div>
            </Panneau>
          </form>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-6 right-6 left-6 sm:left-auto z-50 sm:max-w-sm rounded-lg border border-app-border bg-app-surface">
          <Alerte ton={toast.type}>{toast.message}</Alerte>
        </div>
      )}
    </AppLayout>
  );
}
