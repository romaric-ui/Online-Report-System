'use client';
// Création d'un compte par un administrateur (POST /api/admin/create-admin), affichée dans un Modal.
import { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Alerte } from '../app/AppKit';
import { AIDE_MOT_DE_PASSE, Champ, ChampMotDePasse, erreurMotDePasse } from '../auth/AuthKit';

const ROLES = [
  { value: 'admin', label: 'Administrateur', texte: 'Accès complet au back-office.' },
  { value: 'user',  label: 'Utilisateur',    texte: 'Compte standard de la plateforme.' },
];

const VIDE = { prenom: '', nom: '', email: '', password: '', confirmation: '', role: 'admin' };

/**
 * @param {(compte: object) => void} onSaved reçoit { id, nom, prenom, email, role }
 * @param {() => void} onCancel
 * @param {(modifie: boolean) => void} [onModifie]
 */
export default function FormulaireCompte({ onSaved, onCancel, onModifie }) {
  const [values, setValues] = useState(VIDE);
  const [erreurs, setErreurs] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    onModifie?.(['prenom', 'nom', 'email', 'password', 'confirmation'].some((k) => values[k].trim() !== ''));
  }, [values, onModifie]);

  const set = (f) => (e) => {
    setValues((p) => ({ ...p, [f]: e.target.value }));
    setErreurs((p) => ({ ...p, [f]: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const err = {};
    if (!values.prenom.trim()) err.prenom = 'Le prénom est requis.';
    if (!values.nom.trim()) err.nom = 'Le nom est requis.';
    if (!values.email.trim()) err.email = 'L’email est requis.';
    const mdp = erreurMotDePasse(values.password);
    if (mdp) err.password = mdp;
    if (!mdp && values.confirmation !== values.password) err.confirmation = 'Les deux mots de passe ne correspondent pas.';
    setErreurs(err);
    if (Object.keys(err).length) return;

    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/admin/create-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prenom: values.prenom.trim(),
          nom: values.nom.trim(),
          email: values.email.trim(),
          password: values.password,
          role: values.role,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Le compte n’a pas pu être créé.');
      onModifie?.(false);
      onSaved(json.data.admin);
    } catch (err2) {
      setError(err2.message || 'Erreur inattendue');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <Alerte>{error}</Alerte>

      <fieldset>
        <legend className="input-neu-label">Rôle du compte</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {ROLES.map((r) => (
            <label key={r.value}
              className={`flex gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${values.role === r.value ? 'border-app-accent bg-app-accent-soft' : 'border-app-border hover:border-app-border-strong'}`}>
              <input type="radio" name="role" value={r.value} checked={values.role === r.value} onChange={set('role')} className="mt-1 accent-[var(--app-accent)]" />
              <span>
                <span className="block text-[15px] font-semibold text-app-text">{r.label}</span>
                <span className="block text-[13px] text-app-muted">{r.texte}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Champ id="cpt-prenom" label="Prénom" value={values.prenom} onChange={set('prenom')} erreur={erreurs.prenom} autoComplete="off" />
        <Champ id="cpt-nom" label="Nom" value={values.nom} onChange={set('nom')} erreur={erreurs.nom} autoComplete="off" />
      </div>
      <Champ id="cpt-email" label="Email" type="email" value={values.email} onChange={set('email')} erreur={erreurs.email} autoComplete="off" />
      <ChampMotDePasse id="cpt-mdp" label="Mot de passe" value={values.password} onChange={set('password')} erreur={erreurs.password}
        aide={AIDE_MOT_DE_PASSE} jauge autoComplete="new-password" />
      <ChampMotDePasse id="cpt-mdp2" label="Confirmer le mot de passe" value={values.confirmation} onChange={set('confirmation')}
        erreur={erreurs.confirmation} autoComplete="new-password" />

      <p className="text-[13px] text-app-muted">L’email du compte est considéré comme vérifié : la personne peut se connecter tout de suite.</p>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2">
        <button type="button" onClick={onCancel} className="btn btn-soft">Annuler</button>
        <button type="submit" disabled={saving} className="btn btn-primary">
          <UserPlus className="w-4 h-4" aria-hidden="true" />
          {saving ? 'Création…' : values.role === 'admin' ? 'Créer l’administrateur' : 'Créer l’utilisateur'}
        </button>
      </div>
    </form>
  );
}
