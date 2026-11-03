import './globals.css';
import { headers } from 'next/headers';
import { Barlow, Barlow_Condensed, IBM_Plex_Mono } from 'next/font/google';
import { ToastProvider } from './components/ToastProvider';
import AuthProvider from './components/AuthProvider';

const barlow = Barlow({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-barlow', display: 'swap' });
// Polices d'appoint (logotype, surtitres) : chargées seulement par les pages qui les affichent,
// sinon le navigateur signale un préchargement inutile
const barlowCondensed = Barlow_Condensed({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-barlow-condensed', display: 'swap', preload: false });
const plexMono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-plex-mono', display: 'swap', preload: false });

const THEME_SCRIPT = "try{if(localStorage.getItem('theme')==='dark')document.documentElement.setAttribute('data-theme','dark')}catch(e){}";

export const metadata = {
  title: 'PROJECTRA',
  description: 'Pilotez vos chantiers BTP : suivi, équipes, budget, planning et sécurité.',
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Nonce de la CSP, posé par le middleware : sans lui, le navigateur bloque le script du thème.
  // Lire les en-têtes rend chaque page dynamique (un nonce différent à chaque requête).
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="fr" className={`${barlow.variable} ${barlowCondensed.variable} ${plexMono.variable}`} suppressHydrationWarning>
      <head>
        <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
        {/* Thème choisi appliqué avant le premier affichage (sinon flash en clair) */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body suppressHydrationWarning>
        <AuthProvider>
          <ToastProvider>
            {children}
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  )
}
