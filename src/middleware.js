import { NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { nouveauNonce, politiqueContenu, entetesCommuns, adresseHttps } from '../lib/entetes-securite.js';
import { aLeDroit } from '../lib/droits.js';

// Fichiers statiques de public/ (logo, images) : seuls chemins publics repérés par leur extension
const FICHIER_STATIQUE = /\.(?:png|jpe?g|gif|webp|svg|ico|txt|xml|webmanifest|woff2?)$/i;

const publicRoutes = [
  '/',
  '/bienvenue',
  '/inscription',
  '/verify-otp',
  '/verify-email',
  '/forgot-password',
  '/reset-password',
  '/admin-login',
];

// Routes accessibles aux comptes particuliers (sans entreprise)
const particulierRoutes = [
  '/dashboard',
  '/reports',
  '/parametres',
  '/profil',
  '/demo',
  '/bienvenue',
  '/abonnement-particulier',
];

export async function middleware(request) {
  const production = process.env.NODE_ENV === 'production';
  const { pathname } = request.nextUrl;

  // En-têtes de sécurité sur toute réponse, redirections comprises
  const securiser = (res, csp) => {
    for (const [nom, valeur] of Object.entries(entetesCommuns({ production }))) res.headers.set(nom, valeur);
    if (csp) res.headers.set('Content-Security-Policy', csp);
    return res;
  };

  const https = adresseHttps(request.nextUrl, request.headers, { production });
  if (https) return securiser(NextResponse.redirect(https, 308));

  // API : pas de page, donc pas de CSP ; réponses privées jamais gardées en cache
  // (sauf /api/fichiers, qui règle lui-même son cache privé)
  if (pathname.startsWith('/api/')) {
    const res = securiser(NextResponse.next());
    if (!pathname.startsWith('/api/fichiers/')) res.headers.set('Cache-Control', 'no-store');
    return res;
  }

  // Nonce transmis à Next par l'en-tête CSP de la requête (il l'ajoute à ses propres scripts)
  // et au layout par x-nonce (script du thème)
  const nonce = nouveauNonce();
  const csp = politiqueContenu(nonce, { production });
  const entetesRequete = new Headers(request.headers);
  entetesRequete.set('x-nonce', nonce);
  entetesRequete.set('Content-Security-Policy', csp);
  const response = securiser(NextResponse.next({ request: { headers: entetesRequete } }), csp);
  const rediriger = (chemin) => securiser(NextResponse.redirect(new URL(chemin, request.url)), csp);

  // Routes publiques
  const isPublic = publicRoutes.some(route => pathname === route)
    || pathname.startsWith('/invitation/')
    || pathname.startsWith('/_next/')
    || pathname.startsWith('/uploads/')
    || pathname.startsWith('/demo')
    || pathname.startsWith('/upgrade')
    || FICHIER_STATIQUE.test(pathname);

  if (isPublic) return response;

  // Vérifier la session
  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });

  // Pas connecté → accueil, ou connexion admin pour le back-office
  if (!token) {
    const isAdminPath = pathname === '/admin' || pathname.startsWith('/admin/');
    return rediriger(isAdminPath ? '/admin-login' : '/');
  }

  // Compte bloqué ou supprimé, ou mot de passe changé depuis la connexion → déconnexion
  if (token.blocked || token.revoked) {
    const motif = token.blocked ? 'ACCOUNT_BLOCKED' : 'PASSWORD_CHANGED';
    const res = rediriger(`/?error=${motif}`);
    res.cookies.delete('next-auth.session-token');
    res.cookies.delete('__Secure-next-auth.session-token');
    return res;
  }

  // Back-office réservé aux administrateurs de la plateforme
  // (les API /api/admin vérifient aussi le rôle de leur côté)
  if ((pathname === '/admin' || pathname.startsWith('/admin/')) && token.role !== 'admin') {
    return rediriger('/');
  }

  // Compte particulier (sans entreprise). Les admins de la plateforme n'ont
  // pas d'entreprise mais doivent pouvoir ouvrir le back-office.
  if (!token.entrepriseId && token.role !== 'admin') {
    const isAllowed = particulierRoutes.some(route =>
      pathname === route || pathname.startsWith(route + '/')
    );
    if (!isAllowed) {
      return rediriger('/upgrade');
    }
  }

  // Paramètres de l'entreprise : son administrateur seul (gererEntreprise), même en lecture.
  // Les particuliers gardent leur page ; PUT /api/parametres refuse aussi les autres rôles.
  if (token.entrepriseId && !aLeDroit(token.roleEntreprise, 'gererEntreprise')
    && (pathname === '/parametres' || pathname.startsWith('/parametres/'))) {
    return rediriger('/dashboard-projet');
  }

  return response;
}

export const config = {
  // Tout sauf les fichiers compilés de Next (servis avec leur type exact)
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
