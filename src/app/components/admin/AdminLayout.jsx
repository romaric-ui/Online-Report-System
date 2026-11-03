'use client';
// Structure du back-office (/admin/*) : barre latérale propre à l'administration, mêmes rôles sb-* que l'app.
// L'accès est vérifié par le middleware et par chaque route /api/admin.
import { useCallback, useEffect, useState } from 'react';
import { useSession, signOut } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { BarChart3, Users, FileText, MessageSquare, LogOut, Menu, ShieldCheck, ShieldAlert } from 'lucide-react';
import ThemeToggle from '../ThemeToggle';

const LIENS = [
  { label: 'Tableau de bord', icon: BarChart3,     href: '/admin/dashboard' },
  { label: 'Utilisateurs',    icon: Users,         href: '/admin/users' },
  { label: 'Rapports',        icon: FileText,      href: '/admin/reports',  compteur: 'rapports' },
  { label: 'Messages',        icon: MessageSquare, href: '/admin/messages', compteur: 'messages' },
  { label: 'Journal de sécurité', icon: ShieldAlert, href: '/admin/journal' },
];

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sb-accent';

/** À appeler après une action qui change les compteurs de la barre latérale. */
export function rafraichirCompteursAdmin() {
  window.dispatchEvent(new Event('admin:compteurs'));
}

function Marque() {
  return (
    <span className="flex items-center gap-2 text-sb-text">
      <span aria-hidden="true" className="w-2.5 h-2.5 bg-sb-accent" />
      <span className="font-display font-bold text-display-md uppercase tracking-[0.06em]">PROJECTRA</span>
    </span>
  );
}

function AdminSidebar({ onNavigate, compteurs }) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const nom = [session?.user?.prenom, session?.user?.nom].filter(Boolean).join(' ') || session?.user?.name || 'Administrateur';

  return (
    <aside className="w-sb h-dvh flex flex-col bg-sb-bg border-r border-sb-border font-ui text-sb-text">
      <div className="h-14 shrink-0 px-4 flex items-center justify-between border-b border-sb-border">
        <Marque />
        <ThemeToggle
          className={`w-8 h-8 rounded-sb flex items-center justify-center shrink-0 border border-transparent hover:bg-sb-hover hover:border-sb-border transition-colors motion-reduce:transition-none ${focusRing}`}
        />
      </div>

      <nav aria-label="Navigation de l’administration" className="flex-1 overflow-y-auto px-2 pb-4">
        <p className="px-3 pt-5 pb-1.5 flex items-center gap-1.5 font-display font-semibold text-ui-xs uppercase tracking-[0.14em] text-sb-muted">
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" /> Administration
        </p>
        <ul className="space-y-0.5">
          {LIENS.map((lien) => {
            const actif = pathname === lien.href || pathname.startsWith(lien.href + '/');
            const n = lien.compteur ? compteurs[lien.compteur] : 0;
            return (
              <li key={lien.href} className="group/nav">
                <Link
                  href={lien.href}
                  onClick={onNavigate}
                  aria-current={actif ? 'page' : undefined}
                  className={`relative flex items-center gap-3 h-sb-item pl-4 pr-3 rounded-sb border text-ui-base transition-colors duration-150 motion-reduce:transition-none ${focusRing} ${
                    actif
                      ? 'bg-sb-active border-sb-border text-sb-text font-semibold'
                      : 'border-transparent text-sb-muted font-medium hover:bg-sb-hover hover:text-sb-text'
                  }`}
                >
                  {actif && <span aria-hidden="true" className="sb-hazard absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-sm" />}
                  <lien.icon
                    className={`w-[18px] h-[18px] shrink-0 ${actif ? 'text-sb-accent' : 'text-sb-faint group-hover/nav:text-sb-muted'}`}
                    strokeWidth={actif ? 2.25 : 1.75}
                  />
                  <span className="flex-1 truncate">{lien.label}</span>
                  {n > 0 && (
                    <span className="min-w-[1.5rem] h-6 px-1.5 rounded-full border border-sb-border bg-sb-bg font-data text-ui-xs font-semibold text-sb-text flex items-center justify-center">
                      <span className="sr-only">{lien.compteur === 'messages' ? 'Messages non lus : ' : 'Rapports en attente : '}</span>
                      {n}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="shrink-0 border-t border-sb-border p-2 space-y-0.5">
        <div className="flex items-center gap-3 p-2">
          <span aria-hidden="true" className="w-8 h-8 shrink-0 rounded-sb flex items-center justify-center bg-sb-avatar text-white font-display font-bold text-[15px]">
            {nom[0]?.toUpperCase() || 'A'}
          </span>
          <span className="min-w-0">
            <span className="block text-ui-base font-semibold truncate">{nom}</span>
            <span className="block font-data text-ui-xs text-sb-muted truncate">{session?.user?.email || ''}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: '/admin-login' })}
          className={`w-full flex items-center gap-3 h-sb-item pl-4 pr-3 rounded-sb text-ui-base font-medium text-sb-muted hover:text-sb-danger hover:bg-sb-danger-bg transition-colors motion-reduce:transition-none ${focusRing}`}
        >
          <LogOut className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />
          Se déconnecter
        </button>
      </div>
    </aside>
  );
}

export default function AdminLayout({ children }) {
  const [menuOuvert, setMenuOuvert] = useState(false);
  const [compteurs, setCompteurs] = useState({ rapports: 0, messages: 0 });

  const charger = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/dashboard');
      if (!res.ok) return;
      const json = await res.json();
      if (!json.success) return;
      setCompteurs({ rapports: json.data.reports?.pending || 0, messages: json.data.messages?.unread || 0 });
    } catch {
      // Compteurs facultatifs : la navigation reste utilisable sans eux
    }
  }, []);

  useEffect(() => {
    charger();
    window.addEventListener('admin:compteurs', charger);
    return () => window.removeEventListener('admin:compteurs', charger);
  }, [charger]);

  return (
    <div className="flex min-h-screen overflow-hidden bg-app-bg text-app-text">
      <div className="hidden md:block fixed top-0 left-0 h-screen z-40">
        <AdminSidebar compteurs={compteurs} />
      </div>

      {menuOuvert && (
        <>
          <div className="fixed inset-0 bg-app-overlay z-40 md:hidden" onClick={() => setMenuOuvert(false)} />
          <div className="fixed top-0 left-0 h-screen z-50 md:hidden">
            <AdminSidebar compteurs={compteurs} onNavigate={() => setMenuOuvert(false)} />
          </div>
        </>
      )}

      <div className="flex-1 md:ml-[250px] flex flex-col min-h-screen min-w-0 overflow-x-hidden">
        <div className="md:hidden flex items-center gap-3 px-4 h-14 bg-sb-bg border-b border-sb-border sticky top-0 z-30">
          <button
            type="button"
            onClick={() => setMenuOuvert(true)}
            aria-label="Ouvrir le menu"
            aria-expanded={menuOuvert}
            className={`w-10 h-10 -ml-2 rounded-sb flex items-center justify-center text-sb-muted hover:bg-sb-hover hover:text-sb-text transition-colors ${focusRing}`}
          >
            <Menu className="w-5 h-5" />
          </button>
          <Marque />
          <span className="ml-auto font-data text-ui-xs uppercase tracking-[0.1em] text-sb-muted">Admin</span>
        </div>

        <main className="flex-1 w-full max-w-screen-2xl mx-auto px-4 md:px-6 py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
