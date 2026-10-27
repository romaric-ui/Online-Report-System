"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { RefreshCw } from "lucide-react";
import { homeUrlFor } from "../../../lib/auth-redirect";
import { AuthShell, Alerte, CodeSixChiffres } from "../components/auth/AuthKit";

const VALIDITE_S = 600;     // durée de vie d'un code (lib/auth-codes.js)
const RENVOI_APRES_S = 60;  // délai avant de pouvoir redemander un code

const formatTemps = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function VerifyOTPContent() {
  const router = useRouter();
  // Seul l'email compte : le serveur retrouve le compte lui-même
  const email = useSearchParams().get("email");

  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [restant, setRestant] = useState(VALIDITE_S);

  useEffect(() => {
    if (!email) router.replace("/");
  }, [email, router]);

  useEffect(() => {
    if (restant <= 0) return;
    const t = setTimeout(() => setRestant(r => r - 1), 1000);
    return () => clearTimeout(t);
  }, [restant]);

  const verifier = async (saisi = code) => {
    if (saisi.length !== 6) { setError("Saisissez les 6 chiffres du code."); return; }
    setLoading(true);
    setError("");
    setInfo("");
    try {
      const response = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp: saisi }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(data.error || "Code invalide ou expiré.");
        setCode("");
        return;
      }

      // Jeton à usage unique : connexion sans redemander le mot de passe
      if (data.loginToken) {
        const result = await signIn("jeton", { token: data.loginToken, redirect: false });
        if (result?.ok) {
          const session = await fetch("/api/auth/session").then(r => r.json());
          router.push(homeUrlFor(session?.user));
          return;
        }
      }
      router.push("/?verified=1");
    } catch {
      setError("Erreur réseau pendant la vérification. Réessayez.");
    } finally {
      setLoading(false);
    }
  };

  const renvoyer = async () => {
    setResending(true);
    setError("");
    setInfo("");
    try {
      const response = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (response.ok) {
        setRestant(VALIDITE_S);
        setCode("");
        setInfo("Un nouveau code vient de vous être envoyé.");
      } else {
        const data = await response.json().catch(() => ({}));
        setError(data.error || "Impossible d'envoyer le code. Réessayez plus tard.");
      }
    } catch {
      setError("Erreur réseau pendant l'envoi du code.");
    } finally {
      setResending(false);
    }
  };

  if (!email) return null;

  const renvoiPossible = restant <= VALIDITE_S - RENVOI_APRES_S;

  return (
    <AuthShell
      surtitre="Vérification de l'email"
      titre="Saisissez votre code"
      intro={<>Nous avons envoyé un code à 6 chiffres à <strong className="font-semibold text-app-text break-all">{email}</strong>.</>}
      pied={<>Rien reçu ? Vérifiez vos courriers indésirables, puis demandez un nouveau code.</>}
    >
      <form onSubmit={(e) => { e.preventDefault(); verifier(); }} className="space-y-6">
        <CodeSixChiffres
          value={code}
          onChange={(v) => { setCode(v); setError(""); }}
          onComplete={verifier}
          disabled={loading}
          invalide={!!error}
        />

        <Alerte>{error}</Alerte>
        <Alerte ton="succes">{info}</Alerte>

        <p className="text-[15px] text-app-muted" aria-live="polite">
          {restant > 0
            ? <>Code valable encore <span className="font-data text-app-text">{formatTemps(restant)}</span></>
            : <span className="text-app-danger">Code expiré : demandez-en un nouveau.</span>}
        </p>

        <button type="submit" disabled={loading || code.length !== 6} className="btn btn-primary w-full h-12 text-base">
          {loading ? "Vérification…" : "Vérifier et continuer"}
        </button>

        <button
          type="button"
          onClick={renvoyer}
          disabled={!renvoiPossible || resending}
          className="btn btn-soft w-full h-12 text-base"
        >
          <RefreshCw className={`w-4 h-4 ${resending ? "animate-spin" : ""}`} aria-hidden="true" />
          {resending
            ? "Envoi…"
            : renvoiPossible
              ? "Renvoyer un code"
              : `Renvoyer un code dans ${restant - (VALIDITE_S - RENVOI_APRES_S)} s`}
        </button>
      </form>
    </AuthShell>
  );
}

export default function VerifyOTPPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-app-bg" />}>
      <VerifyOTPContent />
    </Suspense>
  );
}
