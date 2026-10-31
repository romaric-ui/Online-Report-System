import { NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';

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
  const response = NextResponse.next();

  // Headers sécurité
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-XSS-Protection', '1; mode=block');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://www.google.com",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'"
  ].join('; ');
  response.headers.set('Content-Security-Policy', csp);

  const forwardedFor = request.headers.get('x-forwarded-for');
  const realIp = request.headers.get('x-real-ip');
  const ip = forwardedFor?.split(',')[0] || realIp || request.ip || 'unknown';
  response.headers.set('x-forwarded-for', ip);

  const { pathname } = request.nextUrl;

  // Routes publiques
  const isPublic = publicRoutes.some(route => pathname === route)
    || pathname.startsWith('/invitation/')
    || pathname.startsWith('/api/')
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
    return NextResponse.redirect(new URL(isAdminPath ? '/admin-login' : '/', request.url));
  }

  // Compte bloqué ou supprimé, ou mot de passe changé depuis la connexion → déconnexion
  if (token.blocked || token.revoked) {
    const motif = token.blocked ? 'ACCOUNT_BLOCKED' : 'PASSWORD_CHANGED';
    const res = NextResponse.redirect(new URL(`/?error=${motif}`, request.url));
    res.cookies.delete('next-auth.session-token');
    res.cookies.delete('__Secure-next-auth.session-token');
    return res;
  }

  // Back-office réservé aux administrateurs de la plateforme
  // (les API /api/admin vérifient aussi le rôle de leur côté)
  if ((pathname === '/admin' || pathname.startsWith('/admin/')) && token.role !== 'admin') {
    return NextResponse.redirect(new URL('/', request.url));
  }

  // Compte particulier (sans entreprise). Les admins de la plateforme n'ont
  // pas d'entreprise mais doivent pouvoir ouvrir le back-office.
  if (!token.entrepriseId && token.role !== 'admin') {
    const isAllowed = particulierRoutes.some(route =>
      pathname === route || pathname.startsWith(route + '/')
    );
    if (!isAllowed) {
      return NextResponse.redirect(new URL('/upgrade', request.url));
    }
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico).*)',
  ],
};