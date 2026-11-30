"use client";
import "./globals.css";
import { useState, useEffect, useCallback } from "react";
import { useSession, signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { homeUrlFor, pageDeRetour } from "../../lib/auth-redirect";
import Header from "./components/Header";
import AuthModal from "./components/AuthModal";
import Toast from "./components/Toast";
import LandingHero from "./components/LandingHero";
import LandingGallery from "./components/LandingGallery";
import LandingFeatures from "./components/LandingFeatures";
import LandingFeatureShowcase from "./components/LandingFeatureShowcase";
import LandingPricing from "./components/LandingPricing";
import LandingFAQ from "./components/LandingFAQ";
import LandingCTA from "./components/LandingCTA";
import LandingFooter from "./components/LandingFooter";
import LandingTestimonials from "./components/LandingTestimonials";

export default function Home() {
  const { data: session, status } = useSession();
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [toast, setToast] = useState(null);
  const [authError, setAuthError] = useState(null); // ✅ NEW
  // Page à rouvrir après la connexion (?suite=/invitation/…)
  const [suite, setSuite] = useState(null);

  useEffect(() => {
    if (status !== 'authenticated') return;
    // Compte bloqué depuis la connexion : on déconnecte et on affiche le message
    if (session?.blocked || session?.revoked) {
      signOut({ callbackUrl: `/?error=${session.blocked ? 'ACCOUNT_BLOCKED' : 'PASSWORD_CHANGED'}` });
      return;
    }
    if (session?.user) {
      const retour = pageDeRetour(new URLSearchParams(window.location.search).get('suite'));
      router.push(retour || homeUrlFor(session.user));
    }
  }, [status, session, router]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setSuite(pageDeRetour(params.get('suite')));

    // ?login=true : lien « Envoyez-nous un message » de la FAQ pour un visiteur non connecté
    if (params.get('admin') === 'login' || params.get('login') === 'true') {
      setShowAuthModal(true);
    }

    if (params.get('verified') === '1') {
      setShowAuthModal(true);
      setToast({
        message: 'Compte vérifié ! Vous pouvez maintenant vous connecter.',
        type: 'success'
      });
    }

    // ✅ NEW : intercepter l'erreur NextAuth EMAIL_NOT_VERIFIED
    if (params.get('error') === 'EMAIL_NOT_VERIFIED') {
      setAuthError('EMAIL_NOT_VERIFIED');
      setShowAuthModal(true);
      // Nettoyer l'URL sans recharger la page
      window.history.replaceState({}, '', '/');
    }

    // Déconnexion forcée : compte bloqué, ou mot de passe changé depuis la connexion
    if (['ACCOUNT_BLOCKED', 'PASSWORD_CHANGED'].includes(params.get('error'))) {
      setAuthError(params.get('error'));
      setShowAuthModal(true);
      window.history.replaceState({}, '', '/');
    }
  }, []);

  useEffect(() => {
    if (session?.user) {
      const userData = {
        id: session.user.id || session.user.email,
        email: session.user.email,
        nom: session.user.name || session.user.nom,
        prenom: session.user.prenom || '',
        isGoogle: !!session.user.isGoogleUser,
        isAuthenticated: true
      };
      setUser(userData);
      localStorage.setItem('user', JSON.stringify(userData));
    } else if (status === 'unauthenticated') {
      setUser(null);
      localStorage.removeItem('user');
    }
  }, [session, status]);

  const handleLogin = () => {
    setShowAuthModal(false);
    setAuthError(null); // ✅ NEW : reset erreur après login réussi
    if (pendingAction) setPendingAction(null);
  };

  const handleLogout = () => {
    setPendingAction(null);
  };

  const getDashboardUrl = useCallback(() => homeUrlFor(session?.user), [session]);

  const handleGetStarted = useCallback(() => {
    if (status === 'authenticated' && session?.user) {
      window.location.href = getDashboardUrl();
    } else if (status === 'loading') {
      setTimeout(() => {
        if (session?.user) {
          window.location.href = getDashboardUrl();
        } else {
          setShowAuthModal(true);
        }
      }, 500);
    } else {
      setShowAuthModal(true);
    }
  }, [status, session, getDashboardUrl]);

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-nuit">
        <div className="w-10 h-10 border-4 border-orange-vif border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (status === 'authenticated') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-nuit">
        <div className="w-10 h-10 border-4 border-orange-vif border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-nuit">
      <Header user={user} onLogout={handleLogout} onShowAuth={() => setShowAuthModal(true)} />
      <LandingHero onGetStarted={handleGetStarted} isAuthenticated={false} />
      <LandingGallery />
      <LandingFeatures />
      <LandingFeatureShowcase />
      <LandingTestimonials />
      <LandingPricing onGetStarted={() => setShowAuthModal(true)} isAuthenticated={false} />
      <LandingFAQ />
      <LandingCTA onGetStarted={handleGetStarted} isAuthenticated={false} />
      <LandingFooter />

      <AuthModal
        isOpen={showAuthModal}
        onClose={() => {
          setShowAuthModal(false);
          setPendingAction(null);
          setAuthError(null); // ✅ NEW
        }}
        onLogin={handleLogin}
        initialError={authError} // ✅ NEW : prop pour afficher l'erreur dans le modal
        suite={suite}
      />

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}