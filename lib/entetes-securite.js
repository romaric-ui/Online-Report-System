// En-têtes de sécurité du site (OWASP A02), posés par src/middleware.js sur les pages,
// les API, les fichiers de public/ et les redirections.

const HSTS_DUREE = 63072000; // 2 ans, durée recommandée

// Valeur aléatoire propre à chaque requête : seuls les scripts qui la portent s'exécutent.
// Web Crypto, disponible dans le runtime du middleware comme dans Node.
export function nouveauNonce() {
  const octets = new Uint8Array(16);
  crypto.getRandomValues(octets);
  return btoa(String.fromCharCode(...octets));
}

// Content-Security-Policy des pages.
// Scripts : uniquement ceux qui portent le nonce, et ceux qu'ils chargent ('strict-dynamic', pour les
// morceaux de Next et les import() de jspdf). 'unsafe-eval' seulement en développement (rechargement à chaud).
// Styles : 'unsafe-inline' reste nécessaire pour les attributs style de React ; une injection de CSS
// ne peut pas exécuter de code.
export function politiqueContenu(nonce, { production }) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${production ? '' : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://www.google.com",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    production && 'upgrade-insecure-requests',
  ].filter(Boolean).join('; ');
}

// En-têtes posés sur toutes les réponses
export function entetesCommuns({ production }) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    // Filtre XSS des anciens navigateurs : désactivé, il ouvrait lui-même des failles (recommandation OWASP)
    'X-XSS-Protection': '0',
    // HTTPS obligatoire pour le navigateur pendant 2 ans. Ignoré par le navigateur sur une page servie
    // en HTTP, d'où aussi la redirection HTTP → HTTPS du middleware.
    ...(production && { 'Strict-Transport-Security': `max-age=${HSTS_DUREE}; includeSubDomains` }),
  };
}

// Adresse HTTPS vers laquelle renvoyer une requête arrivée en HTTP, null sinon.
// Production derrière un proxy (Nginx, Netlify…), qui signale le protocole et le domaine d'origine :
// l'URL vue par Next garde l'hôte local du serveur. Pas en local : `npm start` sur
// http://localhost doit rester utilisable.
export function adresseHttps(url, enTetes, { production }) {
  if (!production || enTetes.get('x-forwarded-proto') !== 'http') return null;
  const hote = enTetes.get('x-forwarded-host') || enTetes.get('host') || url.host;
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(hote)) return null;
  return `https://${hote.replace(/:\d+$/, '')}${url.pathname}${url.search}`;
}
