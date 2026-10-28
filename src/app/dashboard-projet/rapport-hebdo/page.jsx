'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, Building2, TrendingUp, Wallet, AlertTriangle, ArrowUpRight, ShieldCheck } from 'lucide-react';
import AppLayout from '../../components/AppLayout';
import StatutBadge, { statutLabel } from '../../components/StatutBadge';
import { Alerte, Chargement, EnTetePage, GrilleKpi, Kpi, Panneau, Progression } from '../../components/app/AppKit';

// ─── Constantes ───────────────────────────────────────────────────────────────

const URGENCE_CLASSES = {
  rouge:  'border-[var(--st-alerte-fg)] bg-[var(--st-alerte-bg)] text-[var(--st-alerte-fg)]',
  orange: 'border-[var(--st-attente-fg)] bg-[var(--st-attente-bg)] text-[var(--st-attente-fg)]',
};

function fmtCurrency(n) {
  if (!n) return '—';
  return new Intl.NumberFormat('fr-FR', { style:'currency', currency:'EUR', maximumFractionDigits:0 }).format(n);
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day:'numeric', month:'long' });
}

// ─── Génération PDF ───────────────────────────────────────────────────────────

async function genererPDFHebdo(data) {
  const { default: jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const dateGen = new Date().toLocaleDateString('fr-FR', { day:'numeric', month:'long', year:'numeric' });

  const addFooter = () => {
    const pages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text(`Page ${i} / ${pages}`, W / 2, H - 6, { align: 'center' });
      doc.text('PROJECTRA — Résumé hebdomadaire', 14, H - 6);
      doc.text(dateGen, W - 14, H - 6, { align: 'right' });
      doc.setTextColor(0);
    }
  };

  // ── EN-TÊTE ──
  doc.setFillColor(28, 35, 41);
  doc.rect(0, 0, W, 45, 'F');
  doc.setFillColor(239, 91, 12);
  doc.rect(0, 45, W, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.setFont('helvetica', 'bold');
  doc.text('RÉSUMÉ HEBDOMADAIRE', W / 2, 18, { align: 'center' });
  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.text(data.entreprise_nom || '', W / 2, 27, { align: 'center' });
  doc.setFontSize(9);
  doc.text(
    `Semaine du ${fmtDate(data.periode?.debut)} au ${fmtDate(data.periode?.fin)}`,
    W / 2, 36, { align: 'center' }
  );
  doc.setTextColor(0);

  let y = 55;

  // ── RÉSUMÉ GLOBAL ──
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(28, 35, 41);
  doc.text('Résumé global', 14, y);
  doc.setTextColor(0);
  y += 2;

  const r = data.resume || {};
  autoTable(doc, {
    startY: y,
    head: [['Chantiers actifs', 'Progression moy.', 'Budget total', 'Dépenses', 'Incidents semaine']],
    body: [[
      r.chantiers_actifs ?? 0,
      `${r.progression_moyenne ?? 0}%`,
      fmtCurrency(r.budget_total),
      fmtCurrency(r.depense_totale),
      r.incidents_semaine ?? 0,
    ]],
    styles: { fontSize: 9, halign: 'center' },
    headStyles: { fillColor: [28, 35, 41], textColor: 255 },
    margin: { left: 14, right: 14 },
  });
  y = doc.lastAutoTable.finalY + 10;

  // ── CHANTIERS ──
  if (data.chantiers?.length > 0) {
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(28, 35, 41);
    doc.text('Chantiers en cours', 14, y);
    doc.setTextColor(0);
    y += 2;

    autoTable(doc, {
      startY: y,
      head: [['Chantier', 'Statut', 'Progression', 'Budget consommé']],
      body: data.chantiers.map(c => {
        const depPct = c.budget_prevu > 0
          ? `${Math.round((parseFloat(c.total_depense) / parseFloat(c.budget_prevu)) * 100)}%`
          : '—';
        return [
          c.nom + (c.reference ? ` (${c.reference})` : ''),
          statutLabel(c.statut),
          `${Math.round(parseFloat(c.progression) || 0)}%`,
          depPct,
        ];
      }),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [28, 35, 41], textColor: 255 },
      alternateRowStyles: { fillColor: [244, 246, 247] },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 10;
  }

  // ── ALERTES ──
  if (data.alertes?.length > 0) {
    if (y > H - 60) { doc.addPage(); y = 20; }
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(220, 38, 38);
    doc.text('Alertes', 14, y);
    doc.setTextColor(0);
    y += 2;

    autoTable(doc, {
      startY: y,
      head: [['Type', 'Message']],
      body: data.alertes.map(a => [a.type, a.message]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [220, 38, 38], textColor: 255 },
      alternateRowStyles: { fillColor: [255, 245, 245] },
      margin: { left: 14, right: 14 },
    });
  }

  addFooter();
  doc.save(`resume_hebdo_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// ─── Page ─────────────────────────────────────────────────────────────────────

const thCls = 'px-5 py-3 text-left font-data text-[12px] font-medium uppercase tracking-[0.06em] text-app-muted';

export default function RapportHebdoPage() {
  const router = useRouter();

  const [data, setData]             = useState(null);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState('');
  const [pdfLoading, setPdfLoading] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res  = await fetch('/api/dashboard-projet/rapport-hebdo');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur de chargement');
      setData(json.data);
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handlePDF = async () => {
    if (!data) return;
    setPdfLoading(true);
    try {
      await genererPDFHebdo(data);
    } catch (err) {
      setError('Erreur lors de la création du PDF : ' + (err.message || ''));
    } finally {
      setPdfLoading(false);
    }
  };

  const periode = data?.periode
    ? `Semaine du ${fmtDate(data.periode.debut)} au ${fmtDate(data.periode.fin)}`
    : 'Bilan des sept derniers jours';
  const incidents = data?.resume?.incidents_semaine ?? 0;

  return (
    <AppLayout>
      <EnTetePage
        niveau="h1"
        titre="Résumé hebdomadaire"
        description={data?.entreprise_nom ? `${periode} · ${data.entreprise_nom}` : periode}
        actions={(
          <button type="button" onClick={handlePDF} disabled={pdfLoading || loading || !data} className="btn btn-primary">
            <Download className="w-4 h-4" aria-hidden="true" />
            {pdfLoading ? 'Création du PDF…' : 'Télécharger le PDF'}
          </button>
        )}
      />

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement du résumé…" />
      ) : data && (
        <div className="space-y-6">
          <GrilleKpi className="">
            <Kpi icone={Building2} label="Chantiers actifs" valeur={data.resume.chantiers_actifs ?? 0} />
            <Kpi icone={TrendingUp} label="Progression moyenne" valeur={`${data.resume.progression_moyenne ?? 0} %`} />
            <Kpi icone={Wallet} label="Dépenses de la semaine" valeur={fmtCurrency(data.resume.depense_totale)} />
            <Kpi icone={AlertTriangle} label="Incidents de la semaine" valeur={incidents} ton={incidents > 0 ? 'alerte' : 'neutre'} />
          </GrilleKpi>

          <Panneau titre="Chantiers" compteur={data.chantiers.length} corps={false}>
            {data.chantiers.length === 0 ? (
              <p className="px-5 py-8 text-center text-[15px] text-app-muted">Aucun chantier actif cette semaine.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px]">
                  <thead className="bg-app-subtle border-b border-app-border">
                    <tr>
                      <th scope="col" className={thCls}>Chantier</th>
                      <th scope="col" className={thCls}>Statut</th>
                      <th scope="col" className={thCls}>Progression</th>
                      <th scope="col" className={thCls}>Budget consommé</th>
                      <th scope="col" className={thCls}>Dernière activité</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-app-border">
                    {data.chantiers.map((c) => {
                      const depPct = c.budget_prevu > 0
                        ? Math.round((parseFloat(c.total_depense) / parseFloat(c.budget_prevu)) * 100)
                        : 0;
                      const enRetard = c.date_fin_prevue && new Date(c.date_fin_prevue) < new Date() && !['termine', 'annule'].includes(c.statut);
                      return (
                        <tr key={c.id_chantier} className="hover:bg-app-hover transition-colors">
                          <td className="px-5 py-3">
                            <button
                              type="button"
                              onClick={() => router.push(`/chantiers/${c.id_chantier}`)}
                              className="text-left text-[15px] font-semibold text-app-text hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent rounded"
                            >
                              {c.nom}
                            </button>
                            <p className="font-data text-[13px] text-app-muted">
                              {c.reference ? `Réf. ${c.reference}` : 'Sans référence'}
                              {enRetard && <span className="ml-2 font-ui font-semibold text-app-danger">En retard</span>}
                            </p>
                          </td>
                          <td className="px-5 py-3"><StatutBadge statut={c.statut} /></td>
                          <td className="px-5 py-3 w-48">
                            <Progression valeur={parseFloat(c.progression) || 0} label={`Progression de ${c.nom}`} />
                          </td>
                          <td className={`px-5 py-3 text-[15px] ${depPct >= 90 ? 'font-semibold text-app-danger' : 'text-app-text'}`}>
                            {depPct > 0 ? `${depPct} %` : '—'}
                          </td>
                          <td className="px-5 py-3 text-[14px] text-app-muted whitespace-nowrap">
                            {c.derniere_activite ? new Date(c.derniere_activite).toLocaleDateString('fr-FR') : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panneau>

          <Panneau titre="Alertes" compteur={data.alertes.length > 0 ? data.alertes.length : undefined} corps={false}>
            {data.alertes.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <ShieldCheck aria-hidden="true" className="w-8 h-8 text-app-success mx-auto mb-2" />
                <p className="text-[15px] text-app-muted">Aucune alerte cette semaine.</p>
              </div>
            ) : (
              <ul className="divide-y divide-app-border">
                {data.alertes.map((a, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => router.push(a.lien)}
                      className={`w-full flex items-start gap-3 px-5 py-3.5 text-left border-l-4 hover:brightness-[0.97] transition focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-app-accent ${URGENCE_CLASSES[a.urgence] || 'border-app-border-strong bg-app-subtle text-app-text'}`}
                    >
                      <AlertTriangle aria-hidden="true" className="w-5 h-5 shrink-0 mt-px" />
                      <span className="text-[15px] leading-snug flex-1">{a.message}</span>
                      <ArrowUpRight aria-hidden="true" className="w-5 h-5 shrink-0 mt-px" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panneau>
        </div>
      )}
    </AppLayout>
  );
}
