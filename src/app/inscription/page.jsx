"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { PAYS_LIST } from "../../../lib/countries";
import { AuthShell, Alerte, Champ, ChampMotDePasse, Etapes, erreurMotDePasse, AIDE_MOT_DE_PASSE } from "../components/auth/AuthKit";

const VALIDE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function InscriptionPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [erreurs, setErreurs] = useState({});
  // Compte créé mais code non envoyé : on propose de réessayer
  const [emailEnAttente, setEmailEnAttente] = useState(null);
  const [formData, setFormData] = useState({
    entrepriseNom: "",
    entreprisePays: "",
    entrepriseTelephone: "",
    entrepriseEmailContact: "",
    adminNom: "",
    adminPrenom: "",
    adminEmail: "",
    adminPassword: "",
    adminPasswordConfirm: "",
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (erreurs[name]) setErreurs((prev) => ({ ...prev, [name]: undefined }));
  };

  const validerEtape1 = () => {
    const e = {};
    if (!formData.entrepriseNom.trim()) e.entrepriseNom = "Indiquez le nom de l'entreprise.";
    if (formData.entrepriseEmailContact && !VALIDE_EMAIL.test(formData.entrepriseEmailContact)) {
      e.entrepriseEmailContact = "Adresse email invalide.";
    }
    setErreurs(e);
    return !Object.keys(e).length;
  };

  const validerEtape2 = () => {
    const e = {};
    if (!formData.adminPrenom.trim()) e.adminPrenom = "Indiquez votre prénom.";
    if (!formData.adminNom.trim()) e.adminNom = "Indiquez votre nom.";
    if (!VALIDE_EMAIL.test(formData.adminEmail.trim())) e.adminEmail = "Adresse email invalide.";
    const erreurMdp = erreurMotDePasse(formData.adminPassword);
    if (erreurMdp) e.adminPassword = erreurMdp;
    else if (formData.adminPassword !== formData.adminPasswordConfirm) {
      e.adminPasswordConfirm = "Les deux mots de passe ne correspondent pas.";
    }
    setErreurs(e);
    return !Object.keys(e).length;
  };

  const suivant = (e) => {
    e.preventDefault();
    setError("");
    if (validerEtape1()) setStep(2);
  };

  // Le serveur retrouve le compte par son email : aucun identifiant n'est envoyé
  const envoyerCode = async (email) => {
    const res = await fetch("/api/auth/send-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    if (!res.ok) return false;
    router.push(`/verify-otp?email=${encodeURIComponent(email)}`);
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setEmailEnAttente(null);
    if (!validerEtape2()) return;
    setLoading(true);

    try {
      const response = await fetch("/api/inscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entreprise: {
            nom: formData.entrepriseNom,
            pays: formData.entreprisePays,
            telephone: formData.entrepriseTelephone,
            email_contact: formData.entrepriseEmailContact,
          },
          admin: {
            nom: formData.adminNom,
            prenom: formData.adminPrenom,
            email: formData.adminEmail,
            mot_de_passe: formData.adminPassword,
          },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error?.message || "Une erreur est survenue lors de l'inscription.");
        return;
      }

      const email = formData.adminEmail.trim();
      if (!(await envoyerCode(email))) {
        setEmailEnAttente(email);
        setError("Votre compte est créé, mais le code de vérification n'a pas pu être envoyé.");
      }
    } catch {
      setError("Erreur réseau, réessayez.");
    } finally {
      setLoading(false);
    }
  };

  const reessayerCode = async () => {
    setLoading(true);
    setError("");
    try {
      if (!(await envoyerCode(emailEnAttente))) {
        setError("L'envoi a encore échoué. Réessayez dans quelques instants.");
      }
    } catch {
      setError("Erreur réseau, réessayez.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      surtitre={`Création d'entreprise · ${String(step).padStart(2, "0")} / 02`}
      titre={step === 1 ? "Votre entreprise" : "Votre compte administrateur"}
      intro={step === 1
        ? "Ces informations apparaîtront sur vos rapports et vos invitations."
        : "Ce compte gère l'entreprise : chantiers, équipes et invitations."}
      pied={<>Déjà inscrit ? <Link href="/?login=true" className="font-semibold text-app-accent-text hover:underline">Se connecter</Link></>}
    >
      <div className="mb-8">
        <Etapes etapes={["Entreprise", "Administrateur"]} active={step} />
      </div>

      {error && (
        <div className="mb-6">
          <Alerte
            action={emailEnAttente && (
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={reessayerCode} disabled={loading} className="btn btn-primary">
                  {loading ? "Envoi…" : "Renvoyer le code"}
                </button>
                <Link href={`/verify-otp?email=${encodeURIComponent(emailEnAttente)}`} className="btn btn-soft">
                  J’ai déjà un code
                </Link>
              </div>
            )}
          >
            {error}
          </Alerte>
        </div>
      )}

      {step === 1 ? (
        <form onSubmit={suivant} className="space-y-5" noValidate>
          <Champ id="ins-nom-ent" label="Nom de l'entreprise" name="entrepriseNom" value={formData.entrepriseNom}
            onChange={handleChange} required autoComplete="organization" placeholder="Ex. : BTP Construction" erreur={erreurs.entrepriseNom} />

          <div>
            <label htmlFor="ins-pays" className="block text-[15px] font-semibold text-app-text mb-2">Pays</label>
            <select id="ins-pays" name="entreprisePays" value={formData.entreprisePays} onChange={handleChange} className="select-neu h-12">
              <option value="">Sélectionner un pays</option>
              {PAYS_LIST.map(({ code, nom }) => <option key={code} value={nom}>{nom}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Champ id="ins-tel-ent" label="Téléphone (facultatif)" type="tel" name="entrepriseTelephone"
              value={formData.entrepriseTelephone} onChange={handleChange} autoComplete="tel" />
            <Champ id="ins-mail-ent" label="Email de contact (facultatif)" type="email" name="entrepriseEmailContact"
              value={formData.entrepriseEmailContact} onChange={handleChange} erreur={erreurs.entrepriseEmailContact} />
          </div>

          <button type="submit" className="btn btn-primary w-full h-12 text-base">
            Continuer <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Champ id="ins-prenom" label="Prénom" name="adminPrenom" value={formData.adminPrenom}
              onChange={handleChange} required autoComplete="given-name" erreur={erreurs.adminPrenom} autoFocus />
            <Champ id="ins-nom" label="Nom" name="adminNom" value={formData.adminNom}
              onChange={handleChange} required autoComplete="family-name" erreur={erreurs.adminNom} />
          </div>

          <Champ id="ins-email" label="Email professionnel" type="email" name="adminEmail" value={formData.adminEmail}
            onChange={handleChange} required autoComplete="email" placeholder="vous@entreprise.com"
            aide="Un code de vérification vous sera envoyé à cette adresse." erreur={erreurs.adminEmail} />

          <ChampMotDePasse id="ins-mdp" label="Mot de passe" name="adminPassword" value={formData.adminPassword}
            onChange={handleChange} required autoComplete="new-password" jauge aide={AIDE_MOT_DE_PASSE}
            erreur={erreurs.adminPassword} />

          <ChampMotDePasse id="ins-mdp2" label="Confirmer le mot de passe" name="adminPasswordConfirm"
            value={formData.adminPasswordConfirm} onChange={handleChange} required autoComplete="new-password"
            erreur={erreurs.adminPasswordConfirm} />

          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-1">
            <button type="button" onClick={() => { setError(""); setErreurs({}); setStep(1); }} className="btn btn-soft h-12 text-base sm:w-auto">
              <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Retour
            </button>
            <button type="submit" disabled={loading} className="btn btn-primary h-12 text-base flex-1">
              {loading ? "Création du compte…" : "Créer mon entreprise"}
            </button>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
