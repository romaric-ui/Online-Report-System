'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Users, FileText, Clock, CheckCircle, XCircle, Ban, MessageSquare, ArrowRight, Activity } from 'lucide-react';
import { Alerte, Chargement, EnTetePage, EtatVide, GrilleKpi, Kpi, Panneau, Pastille } from '../../components/app/AppKit';
import { fmtDate, statutRapport } from '../../components/admin/AdminKit';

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
    { href: '/admin/reports',               icone: FileText,      titre: 'Valider les rapports',   texte: `${stats.reports.pending} en attente` },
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
            <Kpi icone={Clock} label="Rapports en attente" valeur={stats.reports.pending} ton={stats.reports.pending > 0 ? 'accent' : 'neutre'}
              sous="À valider ou rejeter" />
            <Kpi icone={CheckCircle} label="Rapports validés" valeur={stats.reports.validated} ton="ok"
              sous={`Sur ${stats.reports.total} rapport${stats.reports.total > 1 ? 's' : ''}`} />
            <Kpi icone={XCircle} label="Rapports rejetés" valeur={stats.reports.rejected} ton={stats.reports.rejected > 0 ? 'alerte' : 'neutre'} />
          </GrilleKpi>

          <div className="grid gap-6 lg:grid-cols-3">
            <Panneau titre="Derniers rapports" compteur={stats.activity.length || undefined} className="lg:col-span-2" corps={false}
              action={<Link href="/admin/reports" className="btn btn-soft">Tous les rapports</Link>}>
              {stats.activity.length === 0 ? (
                <div className="p-5"><EtatVide icone={FileText} titre="Aucun rapport" texte="Les rapports créés par les utilisateurs apparaîtront ici." /></div>
              ) : (
                <ul className="divide-y divide-app-border">
                  {stats.activity.map((a) => {
                    const st = statutRapport(a.statut);
                    return (
                      <li key={a.id_rapport} className="flex items-center gap-4 px-5 py-3">
                        <FileText className="w-5 h-5 text-app-faint shrink-0" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] font-semibold text-app-text truncate">{a.nom_chantier || 'Chantier sans nom'}</p>
                          <p className="text-[13px] text-app-muted truncate">{a.prenom} {a.nom} · {fmtDate(a.date_creation)}</p>
                        </div>
                        <Pastille ton={st.ton}>{st.label}</Pastille>
                      </li>
                    );
                  })}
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
