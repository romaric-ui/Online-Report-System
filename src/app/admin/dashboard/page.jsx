'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Users, Building2, Ban, MessageSquare, ArrowRight, Activity, UserPlus } from 'lucide-react';
import { Alerte, Chargement, EnTetePage, EtatVide, GrilleKpi, Kpi, Panneau, Pastille } from '../../components/app/AppKit';
import { Avatar, fmtDate } from '../../components/admin/AdminKit';

// Plateforme seulement : comptes, entreprises, messages. Les chantiers et leurs rapports
// appartiennent aux entreprises, l'administration n'y a pas accès.

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const charger = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, resNotif] = await Promise.all([fetch('/api/admin/dashboard'), fetch('/api/admin/notifications')]);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger le tableau de bord');
      setStats(json.data);
      const notif = await resNotif.json().catch(() => null);
      setNotifications(resNotif.ok && notif?.success ? notif.data || [] : []);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { charger(); }, [charger]);

  const aujourdhui = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const acces = stats ? [
    { href: '/admin/users',                 icone: Users,         titre: 'Gérer les utilisateurs', texte: `${stats.users.total} compte${stats.users.total > 1 ? 's' : ''}` },
    { href: '/admin/messages',              icone: MessageSquare, titre: 'Lire les messages',      texte: `${stats.messages?.unread || 0} non lu${(stats.messages?.unread || 0) > 1 ? 's' : ''}` },
    { href: '/admin/users?statut=bloque',   icone: Ban,           titre: 'Comptes bloqués',        texte: `${stats.users.blocked || 0} compte${(stats.users.blocked || 0) > 1 ? 's' : ''}` },
  ] : [];

  return (
    <>
      <EnTetePage niveau="h1" titre="Tableau de bord" description={`Vue d’ensemble de la plateforme · ${aujourdhui}`} />

      {error && (
        <div className="mb-6">
          <Alerte action={<button type="button" onClick={charger} className="btn btn-soft">Réessayer</button>}>{error}</Alerte>
        </div>
      )}

      {loading && !stats ? (
        <Chargement texte="Chargement du tableau de bord…" />
      ) : stats && (
        <>
          <GrilleKpi>
            <Kpi icone={Users} label="Utilisateurs" valeur={stats.users.total}
              sous={`${stats.users.new} nouveau${stats.users.new > 1 ? 'x' : ''} sur 30 jours`} />
            <Kpi icone={Building2} label="Entreprises" valeur={stats.entreprises.total} />
            <Kpi icone={MessageSquare} label="Messages non lus" valeur={stats.messages.unread} ton={stats.messages.unread > 0 ? 'accent' : 'neutre'}
              sous="Reçus de tous les comptes" />
            <Kpi icone={Ban} label="Comptes bloqués" valeur={stats.users.blocked} ton={stats.users.blocked > 0 ? 'alerte' : 'neutre'} />
          </GrilleKpi>

          <div className="grid gap-6 lg:grid-cols-3">
            <Panneau titre="Derniers inscrits" compteur={stats.recentUsers.length || undefined} className="lg:col-span-2" corps={false}
              action={<Link href="/admin/users" className="btn btn-soft">Tous les comptes</Link>}>
              {stats.recentUsers.length === 0 ? (
                <div className="p-5"><EtatVide icone={UserPlus} titre="Aucun compte" texte="Les comptes créés sur la plateforme apparaîtront ici." /></div>
              ) : (
                <ul className="divide-y divide-app-border">
                  {stats.recentUsers.map((u) => (
                    <li key={u.id_utilisateur} className="flex items-center gap-4 px-5 py-3">
                      <Avatar prenom={u.prenom} nom={u.nom} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold text-app-text truncate">{[u.prenom, u.nom].filter(Boolean).join(' ') || u.email}</p>
                        <p className="text-[13px] text-app-muted truncate">
                          {u.entreprise_nom || 'Compte particulier'} · {fmtDate(u.date_creation)}
                        </p>
                      </div>
                      {u.statut === 'bloque' && <Pastille ton="alerte">Bloqué</Pastille>}
                    </li>
                  ))}
                </ul>
              )}
            </Panneau>

            <div className="space-y-6">
              <Panneau titre="Dernières 24 heures">
                {notifications.length === 0 ? (
                  <p className="text-[15px] text-app-muted">Aucune nouvelle activité.</p>
                ) : (
                  <ul className="space-y-3">
                    {notifications.map((n) => (
                      <li key={n.title} className="flex gap-3">
                        <Activity className="w-4 h-4 mt-1 text-app-faint shrink-0" aria-hidden="true" />
                        <div>
                          <p className="text-[15px] font-semibold text-app-text">{n.title}</p>
                          <p className="text-[13px] text-app-muted">{n.message}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Panneau>

              <Panneau titre="Accès rapides" corps={false}>
                <ul className="divide-y divide-app-border">
                  {acces.map((a) => (
                    <li key={a.href}>
                      <Link href={a.href}
                        className="group flex items-center gap-3 px-5 py-3 hover:bg-app-hover transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-app-accent">
                        <a.icone className="w-5 h-5 text-app-faint shrink-0" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-semibold text-app-text">{a.titre}</span>
                          <span className="block text-[13px] text-app-muted">{a.texte}</span>
                        </span>
                        <ArrowRight className="w-4 h-4 text-app-faint group-hover:text-app-text" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Panneau>
            </div>
          </div>
        </>
      )}
    </>
  );
}
