// Fenêtre de connexion / inscription de l'accueil
"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { X, Building2 } from "lucide-react";
import GoogleSignInButton from "./GoogleSignInButton";
import { Alerte, Champ, ChampMotDePasse, Separateur, Logotype, erreurMotDePasse, AIDE_MOT_DE_PASSE, useAttente } from "./auth/AuthKit";
import { lireErreurConnexion, messageAttente } from "../../../lib/erreur-connexion";
import { homeUrlFor } from "../../../lib/auth-redirect";

// Messages des erreurs renvoyées par NextAuth (result.error)
const LOGIN_ERRORS = {
  CredentialsSignin: "Email ou mot de passe incorrect.",
  ACCOUNT_BLOCKED: "Votre compte a été bloqué. Contactez le service client.",
  RATE_LIMITED: messageAttente(null),
  PASSWORD_CHANGED: "Le mot de passe de ce compte a été modifié : reconnectez-vous.",
};

const VIDE = { nom: "", prenom: "", email: "", telephone: "", password: "", confirmPassword: "" };

// suite : page à rouvrir après la connexion (déjà vérifiée par pageDeRetour), sinon l'accueil du profil
export default function AuthModal({ isOpen, onClose, initialError = null, suite = null }) {
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [formData, setFormData] = useState(VIDE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [champErreurs, setChampErreurs] = useState({});
  const [emailNotVerified, setEmailNotVerified] = useState(false);
  // Limite de tentatives atteinte : temps restant affiché en direct
  const attente = useAttente();
  const messageErreur = attente.enCours ? messageAttente(attente.restant) : error;

  useEffect(() => {
    if (initialError === "EMAIL_NOT_VERIFIED") {
      setEmailNotVerified(true);
      setError("Votre email n'est pas encore vérifié. Saisissez-le puis demandez un nouveau code.");
    } else if (LOGIN_ERRORS[initialError]) {
      setError(LOGIN_ERRORS[initialError]);
    }
  }, [initialError]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const changerMode = (login) => {
    setIsLoginMode(login);
    setError("");
    setChampErreurs({});
    setEmailNotVerified(false);
    setFormData(f => ({ ...VIDE, email: f.email }));
  };

  const handleResendOtp = async () => {
    if (!formData.email) {
      setChampErreurs({ email: "Saisissez votre email pour recevoir un nouveau code." });
      return;
    }
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: formData.email }),
      });
      if (res.ok) {
        window.location.href = `/verify-otp?email=${encodeURIComponent(formData.email)}`;
        return;
      }
      const data = await res.json().catch(() => ({}));
      setError(data?.error || "Impossible d'envoyer le code. Réessayez plus tard.");
    } catch {
      setError("Erreur réseau pendant l'envoi du code.");
    } finally {
      setLoading(false);
    }
  };

  const inscrire = async () => {
    const erreurMdp = erreurMotDePasse(formData.password);
    if (erreurMdp) {
      setChampErreurs({ password: erreurMdp });
      return;
    }
    if (formData.password !== formData.confirmPassword) {
      setChampErreurs({ confirmPassword: "Les deux mots de passe ne correspondent pas." });
      return;
    }

    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nom: formData.nom,
        prenom: formData.prenom,
        email: formData.email,
        telephone: formData.telephone,
        password: formData.password,
      }),
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      if (response.status === 409) {
        setChampErreurs({ email: "Un compte existe déjà avec cet email. Connectez-vous." });
        return;
      }
      setError(data.error || "Erreur lors de l'inscription.");
      return;
    }

    if (data.requiresVerification) {
      window.location.href = `/verify-otp?email=${encodeURIComponent(data.email || formData.email)}`;
      return;
    }

    const result = await signIn("credentials", { email: formData.email, password: formData.password, redirect: false });
    if (!result?.ok) throw new Error("Connexion automatique impossible");
    onClose();
    window.location.reload();
  };

  const connecter = async () => {
    const result = await signIn("credentials", { email: formData.email, password: formData.password, redirect: false });

    if (!result?.ok) {
      if (result?.error === "EMAIL_NOT_VERIFIED") {
        setEmailNotVerified(true);
        setError("Votre email n'est pas encore vérifié. Recevez un nouveau code pour l'activer.");
        return;
      }
      const { code, secondes } = lireErreurConnexion(result?.error);
      if (code === "RATE_LIMITED" && secondes) {
        setError("Vous pouvez réessayer.");
        attente.demarrer(secondes);
        return;
      }
      setError(LOGIN_ERRORS[code] || "Une erreur est survenue. Réessayez.");
      return;
    }

    onClose();
    const sessionData = await fetch("/api/auth/session").then(r => r.json());
    window.location.href = suite || homeUrlFor(sessionData?.user);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    attente.arreter();
    setChampErreurs({});
    setEmailNotVerified(false);
    try {
      await (isLoginMode ? connecter() : inscrire());
    } catch {
      setError("Une erreur est survenue. Réessayez.");
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    if (champErreurs[e.target.name]) setChampErreurs({ ...champErreurs, [e.target.name]: undefined });
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 overflow-y-auto bg-app-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-titre"
        className="w-full max-w-[480px] my-auto rounded-2xl bg-app-surface text-app-text border border-app-border overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 h-16 bg-nuit text-craie">
          <Logotype />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-10 h-10 -mr-2 flex items-center justify-center rounded-full text-craie-2 hover:text-craie hover:bg-white/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-vif"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 sm:px-8 pt-6 pb-8">
          <h2 id="auth-titre" className="sr-only">{isLoginMode ? "Connexion" : "Créer un compte"}</h2>

          <div role="tablist" aria-label="Connexion ou inscription" className="grid grid-cols-2 p-1 rounded-lg bg-app-subtle border border-app-border mb-6">
            {[[true, "Se connecter"], [false, "Créer un compte"]].map(([mode, label]) => (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={isLoginMode === mode}
                onClick={() => changerMode(mode)}
                className={`h-10 rounded-md text-[15px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent ${isLoginMode === mode ? "bg-app-surface text-app-text border border-app-border" : "text-app-muted hover:text-app-text"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {messageErreur && (
            <div className="mb-5">
              <Alerte
                ton={emailNotVerified || (error === "Vous pouvez réessayer." && !attente.enCours) ? "info" : "erreur"}
                action={emailNotVerified && (
                  <button type="button" onClick={handleResendOtp} disabled={loading} className="btn btn-primary w-full">
                    {loading ? "Envoi du code…" : "Recevoir un nouveau code"}
                  </button>
                )}
              >
                {messageErreur}
              </Alerte>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!isLoginMode && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Champ id="auth-prenom" label="Prénom" name="prenom" value={formData.prenom} onChange={handleChange} required autoComplete="given-name" />
                <Champ id="auth-nom" label="Nom" name="nom" value={formData.nom} onChange={handleChange} required autoComplete="family-name" />
              </div>
            )}

            <Champ
              id="auth-email" label="Email" type="email" name="email"
              value={formData.email} onChange={handleChange} required autoComplete="email"
              placeholder="vous@entreprise.com" erreur={champErreurs.email}
            />

            {!isLoginMode && (
              <Champ
                id="auth-tel" label="Téléphone (facultatif)" type="tel" name="telephone"
                value={formData.telephone} onChange={handleChange} autoComplete="tel"
              />
            )}

            <div>
              <ChampMotDePasse
                id="auth-mdp" label="Mot de passe" name="password"
                value={formData.password} onChange={handleChange} required
                minLength={isLoginMode ? undefined : 8}
                autoComplete={isLoginMode ? "current-password" : "new-password"}
                jauge={!isLoginMode} aide={isLoginMode ? undefined : AIDE_MOT_DE_PASSE}
                erreur={champErreurs.password}
              />
              {isLoginMode && (
                <div className="mt-1 text-right">
                  <Link href="/forgot-password" onClick={onClose} className="text-[15px] font-medium text-app-accent-text hover:underline rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent">
                    Mot de passe oublié ?
                  </Link>
                </div>
              )}
            </div>

            {!isLoginMode && (
              <ChampMotDePasse
                id="auth-mdp2" label="Confirmer le mot de passe" name="confirmPassword"
                value={formData.confirmPassword} onChange={handleChange} required minLength={8}
                autoComplete="new-password" erreur={champErreurs.confirmPassword}
              />
            )}

            <button type="submit" disabled={loading} className="btn btn-primary w-full h-12 text-base">
              {loading ? "Patientez…" : isLoginMode ? "Se connecter" : "Créer mon compte"}
            </button>
          </form>

          <Separateur />
          <GoogleSignInButton callbackUrl={suite || '/'} />

          <Link
            href="/inscription"
            className="mt-6 flex items-center gap-3 rounded-lg border border-app-border px-4 py-3 hover:bg-app-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent"
          >
            <Building2 className="w-5 h-5 text-app-faint shrink-0" aria-hidden="true" />
            <span className="text-[15px] leading-snug">
              <span className="block font-semibold">Créer un compte entreprise</span>
              <span className="text-app-muted">Pour gérer vos chantiers et inviter vos équipes</span>
            </span>
          </Link>
        </div>
      </div>
    </div>
  );
}
