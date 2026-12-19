'use client';
// Briques communes des pages de connexion, d'inscription et de vérification.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Eye, EyeOff, AlertCircle, CheckCircle2, Info } from 'lucide-react';
import ThemeToggle from '../ThemeToggle';

const PHOTO = encodeURI("/images/Capture d'écran 2026-10-24 164739.png");

export function Logotype({ className = '' }) {
  return (
    <span className={`flex items-center gap-2 ${className}`}>
      <span aria-hidden="true" className="w-2.5 h-2.5 bg-orange-vif" />
      <span className="font-display font-bold text-2xl uppercase tracking-[0.06em]">PROJECTRA</span>
    </span>
  );
}

/**
 * Mise en page plein écran : panneau photo à gauche (grand écran), formulaire à droite.
 * Sur mobile, le panneau devient une bande sombre avec le logotype.
 */
export function AuthShell({ surtitre, titre, intro, children, pied, retour = { href: '/', label: "Retour à l'accueil" } }) {
  return (
    <div className="min-h-screen flex bg-app-bg text-app-text">
      <aside className="hidden lg:flex relative w-[44%] max-w-[640px] flex-col justify-between overflow-hidden bg-nuit text-craie p-12">
        <img src={PHOTO} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover opacity-35" />
        <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,rgba(11,15,19,.55)_0%,rgba(11,15,19,.85)_70%,#0B0F13_100%)]" />
        <Link href="/" className="relative z-10 w-fit rounded-sm lk-focus"><Logotype /></Link>
        <div className="relative z-10 max-w-md">
          <p className="font-data text-xs uppercase tracking-[0.14em] text-craie-3 mb-4">Gestion de chantier BTP</p>
          <p className="text-[2.4rem] font-semibold leading-[1.02] tracking-[-0.03em]">
            Vos chantiers, vos équipes et vos rapports au même endroit.
          </p>
          <p className="mt-5 text-lg text-craie-2 leading-relaxed">
            Suivi d’avancement, planning, budget et sécurité, depuis le bureau ou la tablette.
          </p>
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-w-0">
        <div className="lg:hidden flex items-center justify-between px-4 sm:px-6 h-16 bg-nuit text-craie">
          <Link href="/" className="rounded-sm lk-focus"><Logotype /></Link>
          <ThemeToggle className="w-10 h-10 rounded-full flex items-center justify-center border border-white/[0.12]" />
        </div>

        <div className="flex items-center justify-between px-4 sm:px-8 pt-6">
          {retour ? (
            <Link href={retour.href} className="inline-flex items-center gap-2 text-[15px] text-app-muted hover:text-app-text rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent">
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              {retour.label}
            </Link>
          ) : <span />}
          <span className="hidden lg:block"><ThemeToggle /></span>
        </div>

        <div className="flex-1 flex items-start sm:items-center justify-center px-4 sm:px-8 py-10">
          <div className="w-full max-w-[460px]">
            {surtitre && <p className="font-data text-xs uppercase tracking-[0.14em] text-app-accent-text mb-3">{surtitre}</p>}
            <h1 className="text-[2rem] sm:text-[2.25rem] font-semibold leading-[1.05] tracking-[-0.025em]">{titre}</h1>
            {intro && <p className="mt-3 text-[17px] text-app-muted leading-relaxed">{intro}</p>}
            <div className="mt-8">{children}</div>
            {pied && <div className="mt-8 pt-6 border-t border-app-border text-[15px] text-app-muted">{pied}</div>}
          </div>
        </div>
      </main>
    </div>
  );
}

const TONS = {
  erreur: { Icone: AlertCircle, cls: 'bg-app-danger-soft text-app-danger', role: 'alert' },
  succes: { Icone: CheckCircle2, cls: 'bg-app-success-soft text-app-success', role: 'status' },
  info:   { Icone: Info, cls: 'bg-app-accent-soft text-app-accent-text', role: 'status' },
};

/**
 * Compte à rebours d'une connexion bloquée (limite de tentatives) : `demarrer(secondes)`, puis `restant`
 * (secondes, 0 une fois écoulé) recalculé chaque seconde.
 */
export function useAttente() {
  const [fin, setFin] = useState(null);
  const [maintenant, setMaintenant] = useState(() => Date.now());
  useEffect(() => {
    if (!fin) return undefined;
    const minuterie = setInterval(() => setMaintenant(Date.now()), 1000);
    return () => clearInterval(minuterie);
  }, [fin]);
  const restant = fin ? Math.max(0, Math.ceil((fin - maintenant) / 1000)) : 0;
  const demarrer = (secondes) => { setMaintenant(Date.now()); setFin(Date.now() + secondes * 1000); };
  return { restant, enCours: Boolean(fin) && restant > 0, demarrer, arreter: () => setFin(null) };
}

export function Alerte({ ton = 'erreur', children, action }) {
  if (!children) return null;
  const { Icone, cls, role } = TONS[ton];
  return (
    <div role={role} className={`flex gap-3 rounded-lg px-4 py-3 text-[15px] leading-snug ${cls}`}>
      <Icone className="w-5 h-5 shrink-0 mt-px" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {children}
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}

/** Champ texte avec libellé et message d'erreur rattaché (aria-describedby). */
export function Champ({ id, label, erreur, aide, className = '', ...props }) {
  const descId = erreur || aide ? `${id}-desc` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-[15px] font-semibold text-app-text mb-2">{label}</label>
      <input
        id={id}
        className="input-neu h-12"
        aria-invalid={erreur ? true : undefined}
        aria-describedby={descId}
        {...props}
      />
      {(erreur || aide) && (
        <p id={descId} className={`mt-1.5 text-[13px] ${erreur ? 'text-app-danger' : 'text-app-muted'}`}>{erreur || aide}</p>
      )}
    </div>
  );
}

// Mêmes règles que validatePassword() (lib/security.js), pour afficher l'erreur sous le champ
export const AIDE_MOT_DE_PASSE = "8 caractères minimum, avec une majuscule, une minuscule et un chiffre.";

export function erreurMotDePasse(mdp) {
  if (!mdp || mdp.length < 8) return "8 caractères minimum.";
  if (!/[A-Z]/.test(mdp) || !/[a-z]/.test(mdp)) return "Ajoutez au moins une majuscule et une minuscule.";
  if (!/\d/.test(mdp)) return "Ajoutez au moins un chiffre.";
  return null;
}

/** Note de 0 à 4 : longueur, majuscule et minuscule, chiffre, caractère spécial. */
export function forceMotDePasse(mdp) {
  if (!mdp) return 0;
  let score = 0;
  if (mdp.length >= 8) score++;
  if (mdp.length >= 12) score++;
  if (/[a-z]/.test(mdp) && /[A-Z]/.test(mdp)) score++;
  if (/\d/.test(mdp) && /[^A-Za-z0-9]/.test(mdp)) score++;
  return mdp.length < 8 ? Math.min(score, 1) : score;
}

const NIVEAUX = ['Trop court', 'Faible', 'Correct', 'Bon', 'Solide'];

/** Mot de passe avec bouton afficher/masquer, et jauge de force en option. */
export function ChampMotDePasse({ id, label, erreur, aide, jauge = false, value, className = '', ...props }) {
  const [visible, setVisible] = useState(false);
  const descId = `${id}-desc`;
  const score = forceMotDePasse(value);
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-[15px] font-semibold text-app-text mb-2">{label}</label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          className="input-neu h-12 pr-12"
          aria-invalid={erreur ? true : undefined}
          aria-describedby={erreur || aide || jauge ? descId : undefined}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible(v => !v)}
          aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
          aria-pressed={visible}
          className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-md text-app-faint hover:text-app-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent"
        >
          {visible ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
        </button>
      </div>
      {jauge && value && (
        <div className="mt-2" aria-hidden="true">
          <div className="grid grid-cols-4 gap-1">
            {[1, 2, 3, 4].map(n => (
              <span key={n} className={`h-1 rounded-full ${score >= n ? (score <= 1 ? 'bg-app-danger' : score === 2 ? 'bg-app-accent' : 'bg-app-success') : 'bg-app-border'}`} />
            ))}
          </div>
        </div>
      )}
      <p id={descId} className={`mt-1.5 text-[13px] ${erreur ? 'text-app-danger' : 'text-app-muted'}`}>
        {erreur || (jauge && value ? `Force : ${NIVEAUX[score]}` : aide)}
      </p>
    </div>
  );
}

/** Six cases pour un code à 6 chiffres : saisie, retour arrière, collage. */
export function CodeSixChiffres({ value, onChange, onComplete, disabled = false, invalide = false }) {
  const refs = useRef([]);
  const chiffres = Array.from({ length: 6 }, (_, i) => value[i] || '');

  const changer = (suivant) => {
    onChange(suivant);
    if (suivant.length === 6) onComplete?.(suivant);
  };

  const saisir = (i, brut) => {
    const c = brut.replace(/\D/g, '');
    if (!c) return;
    if (c.length > 1) { coller(c, i); return; }
    const t = [...chiffres]; t[i] = c;
    const suivant = t.join('').slice(0, 6);
    changer(suivant);
    if (i < 5) refs.current[i + 1]?.focus();
  };

  const coller = (texte, depart = 0) => {
    const c = texte.replace(/\D/g, '').slice(0, 6 - depart);
    if (!c) return;
    const t = [...chiffres];
    c.split('').forEach((d, k) => { t[depart + k] = d; });
    const suivant = t.join('').slice(0, 6);
    changer(suivant);
    refs.current[Math.min(depart + c.length, 5)]?.focus();
  };

  const touche = (i, e) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const t = [...chiffres];
      if (t[i]) { t[i] = ''; onChange(t.join('')); }
      else if (i > 0) { t[i - 1] = ''; onChange(t.join('')); refs.current[i - 1]?.focus(); }
    } else if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
    else if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus();
  };

  return (
    <div role="group" aria-label="Code de vérification à 6 chiffres" className="flex justify-between gap-2 sm:gap-3">
      {chiffres.map((d, i) => (
        <input
          key={i}
          ref={el => { refs.current[i] = el; }}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          value={d}
          disabled={disabled}
          autoFocus={i === 0}
          aria-label={`Chiffre ${i + 1}`}
          aria-invalid={invalide || undefined}
          onChange={e => saisir(i, e.target.value)}
          onKeyDown={e => touche(i, e)}
          onPaste={e => { e.preventDefault(); coller(e.clipboardData.getData('text'), 0); }}
          onFocus={e => e.target.select()}
          className={`w-full min-w-0 h-14 sm:h-16 text-center font-data text-2xl font-medium rounded-lg bg-app-surface text-app-text border outline-none transition-colors focus:border-app-accent focus:ring-[3px] focus:ring-[var(--app-accent-soft)] disabled:opacity-60 ${invalide ? 'border-app-danger' : d ? 'border-app-text' : 'border-app-border-strong'}`}
        />
      ))}
    </div>
  );
}

/** Étapes numérotées « 01 Entreprise — 02 Administrateur ». */
export function Etapes({ etapes, active }) {
  return (
    <ol className="grid gap-px bg-app-border border border-app-border rounded-lg overflow-hidden" style={{ gridTemplateColumns: `repeat(${etapes.length}, minmax(0, 1fr))` }}>
      {etapes.map((label, i) => {
        const n = i + 1;
        const etat = n < active ? 'fait' : n === active ? 'actif' : 'a-venir';
        return (
          <li key={label} aria-current={etat === 'actif' ? 'step' : undefined}
            className={`relative px-4 py-3 ${etat === 'actif' ? 'bg-app-surface' : 'bg-app-subtle'}`}>
            {etat === 'actif' && <span aria-hidden="true" className="absolute left-0 right-0 top-0 h-[3px] bg-app-accent" />}
            <span className={`block font-data text-xs ${etat === 'a-venir' ? 'text-app-faint' : 'text-app-accent-text'}`}>
              {etat === 'fait' ? '✓' : String(n).padStart(2, '0')}
            </span>
            <span className={`block text-[15px] font-semibold ${etat === 'a-venir' ? 'text-app-muted' : 'text-app-text'}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function Separateur({ children = 'ou' }) {
  return (
    <div className="flex items-center gap-4 my-6 text-[13px] text-app-faint" aria-hidden="true">
      <span className="h-px flex-1 bg-app-border" />
      {children}
      <span className="h-px flex-1 bg-app-border" />
    </div>
  );
}
