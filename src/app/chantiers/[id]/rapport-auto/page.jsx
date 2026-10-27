'use client';

import { use, useEffect, useState, useCallback } from 'react';
import { FileBarChart, Download, Clock, Users, ShieldCheck, AlertTriangle, Loader2 } from 'lucide-react';
import StatutBadge from '../../../components/StatutBadge';
import { Alerte, Champ, EnTetePage, EtatVide, GrilleKpi, Kpi, Panneau, Progression } from '../../../components/app/AppKit';

const STATUT_LABELS  = { planifie:'Planifié', en_cours:'En cours', en_pause:'En pause', termine:'Terminé', annule:'Annulé' };
const TACHE_STATUT_LABELS = { a_faire:'À faire', en_cours:'En cours', en_attente:'En attente', termine:'Terminé' };

function fmtCurrency(n) {
  if (!n && n !== 0) return '—';
  return new Intl.NumberFormat('fr-FR', { style:'currency', currency:'EUR', maximumFractionDigits:0 }).format(n);
}
function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR');
}
function hexToRgb(hex) {
  const h = (hex || '#2563eb').replace('#', '');
  return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)];
}

async function genererPDF(data, dateDebut, dateFin, branding, sections) {
  const { default: jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const couleur = branding.couleur_principale || '#2563eb';
  const rgb = hexToRgb(couleur);
  const nomEntreprise = branding.nom || data.chantier.entreprise_nom || 'Mon Entreprise';
  const piedPage = branding.pied_page_rapport || `${nomEntreprise} — Rapport automatique`;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const dateGeneration = new Date().toLocaleDateString('fr-FR', { day:'numeric', month:'long', year:'numeric' });

  const addFooter = () => {
    const pages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFontSize(8); doc.setTextColor(150);
      doc.text(`Page ${i} / ${pages}`, W / 2, H - 6, { align: 'center' });
      doc.text(piedPage, 14, H - 6);
      doc.text(dateGeneration, W - 14, H - 6, { align: 'right' });
      doc.setTextColor(0);
    }
  };

  // PAGE DE GARDE
  doc.setFillColor(...rgb);
  doc.rect(0, 0, W, 55, 'F');
  if (branding.logo_url) {
    try { doc.addImage(branding.logo_url, 'PNG', 14, 8, 30, 15); } catch {}
  }
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22); doc.setFont('helvetica', 'bold');
  doc.text('RAPPORT DE CHANTIER', W / 2, 22, { align: 'center' });
  doc.setFontSize(13); doc.setFont('helvetica', 'normal');
  doc.text(data.chantier.nom || '', W / 2, 33, { align: 'center' });
  doc.setFontSize(10); doc.setTextColor(200, 220, 255);
  doc.text(`Période : ${fmtDate(dateDebut)} → ${fmtDate(dateFin)}`, W / 2, 43, { align: 'center' });
  doc.text(nomEntreprise, W / 2, 50, { align: 'center' });
  doc.setTextColor(0);

  let y = 65;
  const infoLine = (label, val) => {
    doc.setFontSize(10); doc.setFont('helvetica', 'bold');
    doc.text(label + ' :', 14, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(val || '—'), 55, y);
    y += 7;
  };
  infoLine('Entreprise', nomEntreprise);
  infoLine('Client', data.chantier.client_nom);
  infoLine('Adresse', [data.chantier.adresse, data.chantier.ville].filter(Boolean).join(', '));
  infoLine('Statut', STATUT_LABELS[data.chantier.statut] || data.chantier.statut);
  infoLine('Progression', `${Math.round(parseFloat(data.chantier.progression) || 0)}%`);
  infoLine('Période rapport', `${fmtDate(dateDebut)} → ${fmtDate(dateFin)}`);
  infoLine('Date génération', dateGeneration);
  y += 5;

  const sectionTitle = (title) => {
    if (y > H - 40) { doc.addPage(); y = 20; }
    doc.setFontSize(13); doc.setFont('helvetica', 'bold');
    doc.setTextColor(...rgb);
    doc.text(title, 14, y);
    doc.setTextColor(0); y += 2;
  };

  const journal = data.journal || data.journal_semaine || [];
  if (sections.journal && journal.length > 0) {
    sectionTitle('Journal de chantier');
    autoTable(doc, {
      startY: y,
      head: [['Date', 'Météo', 'Travaux réalisés', 'Problèmes']],
      body: journal.map(j => [fmtDate(j.date_journal), j.meteo||'—', (j.travaux_realises||j.resume||'—').substring(0,100), (j.problemes||'—').substring(0,80)]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: rgb, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 10;
  }

  if (sections.taches) {
    sectionTitle('Avancement des tâches');
    const t = data.taches?.stats || {};
    autoTable(doc, {
      startY: y,
      head: [['Total', 'À faire', 'En cours', 'Terminées', 'En retard']],
      body: [[t.total||0, t.a_faire||0, t.en_cours||0, t.terminees||0, t.en_retard||0]],
      styles: { fontSize: 9, halign: 'center' },
      headStyles: { fillColor: rgb, textColor: 255 },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 4;
    if (data.taches?.liste?.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [['Tâche', 'Statut', 'Avancement', 'Fin prévue']],
        body: data.taches.liste.map(t => [t.nom, TACHE_STATUT_LABELS[t.statut]||t.statut, `${Math.round(parseFloat(t.pourcentage)||0)}%`, fmtDate(t.date_fin_prevue)]),
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [100, 116, 139] },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        margin: { left: 14, right: 14 },
      });
      y = doc.lastAutoTable.finalY + 10;
    }
  }

  const equipe = data.equipe || [];
  if (sections.equipe && equipe.length > 0) {
    sectionTitle('Équipe & Présences');
    autoTable(doc, {
      startY: y,
      head: [['Prénom', 'Nom', 'Jours présents', 'Heures totales']],
      body: equipe.map(o => [o.prenom, o.nom, `${o.jours_presents??0} j`, `${o.heures_periode??o.heures_semaine??0} h`]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [124, 58, 237] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 10;
  }

  if (sections.budget) {
    sectionTitle('Budget');
    const b = data.budget || {};
    autoTable(doc, {
      startY: y,
      head: [['Budget prévu', 'Dépenses validées', 'Reste', 'Consommé']],
      body: [[fmtCurrency(b.budget_prevu), fmtCurrency(b.total_depense), fmtCurrency(b.reste), `${b.pourcentage||0}%`]],
      styles: { fontSize: 9, halign: 'center' },
      headStyles: { fillColor: [5, 150, 105] },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 4;
    const depenses = b.depenses || b.depenses_recentes || [];
    if (depenses.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [['Description', 'Catégorie', 'Montant', 'Date']],
        body: depenses.map(d => [d.description||'—', d.categorie||'—', fmtCurrency(d.montant), fmtDate(d.date_depense)]),
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [100, 116, 139] },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        margin: { left: 14, right: 14 },
      });
      y = doc.lastAutoTable.finalY + 10;
    }
  }

  if (sections.securite) {
    sectionTitle('Sécurité HSE');
    const s = data.securite || {};
    const incidents = s.incidents || [];
    autoTable(doc, {
      startY: y,
      head: [['Score HSE moyen', 'Incidents sur la période', 'Dernière checklist']],
      body: [[s.score_hse_moyen !== null ? `${s.score_hse_moyen}%` : '—', incidents.length, s.derniere_checklist ? `${fmtDate(s.derniere_checklist.date_checklist)} — ${s.derniere_checklist.type_checklist}` : 'Aucune']],
      styles: { fontSize: 9, halign: 'center' },
      headStyles: { fillColor: [220, 38, 38] },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 4;
    if (incidents.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [['Titre', 'Date', 'Gravité', 'Statut']],
        body: incidents.map(i => [i.titre||'—', fmtDate(i.date_incident), i.gravite||'—', i.statut||'—']),
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [100, 116, 139] },
        alternateRowStyles: { fillColor: [254, 242, 242] },
        margin: { left: 14, right: 14 },
      });
    }
  }

  addFooter();
  const slug = (data.chantier.nom || 'chantier').replace(/\s+/g, '_').substring(0, 30);
  doc.save(`rapport_${slug}_${dateDebut}_${dateFin}.pdf`);
}

const PERIODES = [
  { label: '7 derniers jours', days: 7 },
  { label: '30 derniers jours', days: 30 },
  { label: 'Ce mois', month: true },
  { label: '3 derniers mois', days: 90 },
];

const SECTIONS = [
  { key: 'journal', label: 'Journal' },
  { key: 'taches', label: 'Tâches' },
  { key: 'equipe', label: 'Équipe' },
  { key: 'budget', label: 'Budget' },
  { key: 'securite', label: 'Sécurité HSE' },
];

const isoJour = (d) => d.toISOString().split('T')[0];

export default function RapportAutoPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);

  const [dateDebut, setDateDebut] = useState(() => isoJour(new Date(Date.now() - 7 * 86400000)));
  const [dateFin, setDateFin]     = useState(() => isoJour(new Date()));
  const [data, setData]           = useState(null);
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState('');
  const [pdfLoading, setPdfLoading] = useState(false);
  // La couleur de l'entreprise ne sert qu'au PDF : l'écran garde les couleurs de l'app
  const [branding, setBranding]   = useState({ couleur_principale: '#2563eb', nom: '', logo_url: '', pied_page_rapport: '' });
  const [sections, setSections]   = useState({ journal: true, taches: true, equipe: true, budget: true, securite: true });

  useEffect(() => {
    fetch('/api/parametres')
      .then((r) => r.json())
      .then((json) => { if (json.success && json.data) setBranding(json.data); })
      .catch(() => {});
  }, []);

  const fetchData = useCallback(async () => {
    if (!dateDebut || !dateFin) return;
    if (dateDebut > dateFin) { setError('La date de début doit précéder la date de fin.'); return; }
    setLoading(true); setError(''); setData(null);
    try {
      const res  = await fetch(`/api/chantiers/${id}/rapport-auto?dateDebut=${dateDebut}&dateFin=${dateFin}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur de chargement');
      setData(json.data);
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setLoading(false);
    }
  }, [id, dateDebut, dateFin]);

  const handlePDF = async () => {
    if (!data) return;
    setPdfLoading(true);
    try { await genererPDF(data, dateDebut, dateFin, branding, sections); }
    catch (err) { setError('Erreur PDF : ' + (err.message || '')); }
    finally { setPdfLoading(false); }
  };

  const setRaccourci = (days, month = false) => {
    const fin = new Date();
    const debut = month ? new Date(fin.getFullYear(), fin.getMonth(), 1) : new Date(Date.now() - days * 86400000);
    setDateDebut(isoJour(debut));
    setDateFin(isoJour(fin));
  };

  const journal = data ? (data.journal || data.journal_semaine || []) : [];
  const photos = data ? (data.photos || data.photos_recentes || []) : [];
  const progression = data ? Math.round(parseFloat(data.chantier.progression) || 0) : 0;
  const nbIncidents = data?.securite?.incidents?.length ?? 0;
  const scoreHse = data?.securite?.score_hse_moyen ?? null;

  return (
    <>
      <EnTetePage titre="Rapport" description="Choisissez une période, vérifiez l’aperçu, puis téléchargez le rapport PDF." />

      <Panneau titre="Période et contenu" className="mb-6">
        <div className="flex flex-wrap gap-2 mb-5">
          {PERIODES.map(({ label, days, month }) => (
            <button key={label} type="button" onClick={() => setRaccourci(days, month)}
              className="h-10 rounded-full border border-app-border-strong bg-app-surface px-4 text-[14px] font-medium text-app-text hover:bg-app-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent">
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
          <Champ label="Date de début" htmlFor="ra-debut">
            <input id="ra-debut" type="date" value={dateDebut} max={dateFin} onChange={(e) => setDateDebut(e.target.value)} className="input-neu" />
          </Champ>
          <Champ label="Date de fin" htmlFor="ra-fin">
            <input id="ra-fin" type="date" value={dateFin} min={dateDebut} onChange={(e) => setDateFin(e.target.value)} className="input-neu" />
          </Champ>
        </div>

        <fieldset className="mb-6">
          <legend className="input-neu-label mb-2">Sections à inclure</legend>
          <div className="flex flex-wrap gap-2">
            {SECTIONS.map(({ key, label }) => (
              <label key={key} className={`flex items-center gap-2 h-10 cursor-pointer rounded-lg border px-3.5 text-[14px] font-medium transition-colors ${sections[key] ? 'border-app-accent bg-app-accent-soft text-app-text' : 'border-app-border-strong bg-app-surface text-app-muted hover:bg-app-hover'}`}>
                <input type="checkbox" checked={sections[key]}
                  onChange={(e) => setSections((p) => ({ ...p, [key]: e.target.checked }))}
                  className="w-4 h-4 accent-[var(--app-accent)]" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={fetchData} disabled={loading || !dateDebut || !dateFin} className="btn btn-primary">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <FileBarChart className="w-4 h-4" aria-hidden="true" />}
            {loading ? 'Chargement…' : 'Générer l’aperçu'}
          </button>
          {data && (
            <button type="button" onClick={handlePDF} disabled={pdfLoading} className="btn btn-soft">
              {pdfLoading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Download className="w-4 h-4" aria-hidden="true" />}
              {pdfLoading ? 'Génération du PDF…' : 'Télécharger le PDF'}
            </button>
          )}
        </div>
      </Panneau>

      {error && <div className="mb-6"><Alerte>{error}</Alerte></div>}

      {!data && !loading && !error && (
        <EtatVide icone={FileBarChart} titre="Aucun aperçu pour l’instant" texte="Le rapport reprend le journal, les tâches, l’équipe, le budget et la sécurité de la période choisie." />
      )}

      {data && (
        <div className="space-y-6">
          <Panneau titre={data.chantier.nom} action={<StatutBadge statut={data.chantier.statut} />}>
            <p className="text-[15px] text-app-muted mb-4">{branding.nom || data.chantier.entreprise_nom}</p>
            <dl className="grid gap-px bg-app-border border border-app-border rounded-lg overflow-hidden sm:grid-cols-3 mb-5">
              {[
                ['Client', data.chantier.client_nom || '—'],
                ['Adresse', [data.chantier.adresse, data.chantier.ville].filter(Boolean).join(', ') || '—'],
                ['Dates du chantier', `${fmtDate(data.chantier.date_debut)} → ${fmtDate(data.chantier.date_fin_prevue)}`],
              ].map(([label, val]) => (
                <div key={label} className="bg-app-surface p-4">
                  <dt className="font-data text-[12px] uppercase tracking-[0.06em] text-app-muted mb-1">{label}</dt>
                  <dd className="text-[15px] font-semibold text-app-text">{val}</dd>
                </div>
              ))}
            </dl>
            <Progression valeur={progression} label="Progression globale" />
          </Panneau>

          {sections.taches && (
            <Panneau titre="Tâches" compteur={data.taches.stats.total}>
              <GrilleKpi colonnes="grid-cols-2 sm:grid-cols-4" className="mb-5">
                <Kpi label="À faire" valeur={data.taches.stats.a_faire || 0} />
                <Kpi label="En cours" valeur={data.taches.stats.en_cours || 0} />
                <Kpi label="Terminées" valeur={data.taches.stats.terminees || 0} ton="ok" />
                <Kpi label="En retard" valeur={data.taches.stats.en_retard || 0} ton={data.taches.stats.en_retard > 0 ? 'alerte' : 'neutre'} />
              </GrilleKpi>
              {data.taches.liste.length > 0 && (
                <ul className="rounded-lg border border-app-border divide-y divide-app-border">
                  {data.taches.liste.map((t, i) => (
                    <li key={i} className="flex items-center gap-3 px-4 py-3">
                      <span className="flex-1 text-[15px] text-app-text font-medium truncate">{t.nom}</span>
                      <StatutBadge statut={t.statut} />
                      <span className="font-data text-[13px] text-app-muted shrink-0 w-12 text-right">{Math.round(parseFloat(t.pourcentage) || 0)} %</span>
                      {t.date_fin_prevue && <span className="hidden sm:inline font-data text-[13px] text-app-faint shrink-0">{fmtDate(t.date_fin_prevue)}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </Panneau>
          )}

          {sections.budget && (
            <Panneau titre="Budget">
              <GrilleKpi colonnes="grid-cols-1 sm:grid-cols-3" className="mb-5">
                <Kpi label="Budget prévu" valeur={fmtCurrency(data.budget.budget_prevu)} />
                <Kpi label="Dépensé (période)" valeur={fmtCurrency(data.budget.total_depense)} ton={data.budget.pourcentage >= 90 ? 'alerte' : 'neutre'} />
                <Kpi label="Reste" valeur={fmtCurrency(data.budget.reste)} />
              </GrilleKpi>
              {data.budget.pourcentage > 0 && (
                <div>
                  <div className="flex items-center justify-between text-[15px] text-app-muted mb-1.5">
                    <span>Consommé sur la période</span>
                    <span className={`font-data font-semibold ${data.budget.pourcentage >= 100 ? 'text-app-danger' : 'text-app-text'}`}>{data.budget.pourcentage} %</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-app-subtle border border-app-border overflow-hidden">
                    <div className={`h-full ${data.budget.pourcentage >= 100 ? 'bg-app-danger' : 'bg-app-accent'}`} style={{ width: `${Math.min(data.budget.pourcentage, 100)}%` }} />
                  </div>
                </div>
              )}
            </Panneau>
          )}

          {sections.equipe && data.equipe.length > 0 && (
            <Panneau titre="Équipe" compteur={data.equipe.length}>
              <ul className="rounded-lg border border-app-border divide-y divide-app-border">
                {data.equipe.map((o, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="flex items-center gap-2 text-[15px] font-medium text-app-text min-w-0">
                      <Users className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                      <span className="truncate">{o.prenom} {o.nom}</span>
                    </span>
                    <span className="font-data text-[13px] text-app-muted shrink-0">
                      {o.jours_presents ?? 0} j · <span className="text-app-text font-medium">{o.heures_periode ?? o.heures_semaine ?? 0} h</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Panneau>
          )}

          {sections.securite && (
            <Panneau titre="Sécurité HSE">
              <GrilleKpi colonnes="grid-cols-1 sm:grid-cols-3" className={nbIncidents > 0 ? 'mb-5' : ''}>
                <Kpi label="Score HSE moyen" valeur={scoreHse !== null ? `${scoreHse} %` : '—'} ton={scoreHse === null ? 'neutre' : scoreHse >= 80 ? 'ok' : scoreHse < 50 ? 'alerte' : 'neutre'} icone={ShieldCheck} />
                <Kpi label="Incidents sur la période" valeur={nbIncidents} ton={nbIncidents > 0 ? 'alerte' : 'neutre'} />
                <Kpi label="Dernière checklist" valeur={data.securite.derniere_checklist ? fmtDate(data.securite.derniere_checklist.date_checklist) : 'Aucune'} />
              </GrilleKpi>
              {nbIncidents > 0 && (
                <ul className="rounded-lg border border-app-border divide-y divide-app-border">
                  {data.securite.incidents.map((inc, i) => (
                    <li key={i} className="flex items-center gap-3 px-4 py-3">
                      <span className="flex-1 text-[15px] text-app-text font-medium truncate">{inc.titre || '—'}</span>
                      <span className="font-data text-[13px] text-app-muted shrink-0">{fmtDate(inc.date_incident)}</span>
                      <span className="shrink-0 rounded-full bg-[var(--st-alerte-bg)] text-[var(--st-alerte-fg)] px-2.5 py-0.5 text-xs font-semibold">{inc.gravite || '—'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panneau>
          )}

          {sections.journal && journal.length > 0 && (
            <Panneau titre="Journal de chantier" compteur={journal.length}>
              <ul className="rounded-lg border border-app-border divide-y divide-app-border">
                {journal.map((j, i) => (
                  <li key={i} className="px-4 py-3">
                    <div className="flex items-center gap-3 mb-1">
                      <Clock className="w-4 h-4 text-app-faint" aria-hidden="true" />
                      <span className="text-[15px] font-semibold text-app-text">{fmtDate(j.date_journal)}</span>
                      {j.meteo && <span className="font-data text-[13px] text-app-muted">{j.meteo}</span>}
                    </div>
                    {j.travaux_realises && <p className="text-[15px] text-app-muted">{j.travaux_realises}</p>}
                    {j.problemes && (
                      <p className="mt-1 flex items-start gap-1.5 text-[15px] text-app-danger">
                        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />{j.problemes}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </Panneau>
          )}

          {photos.length > 0 && (
            <Panneau titre="Photos" compteur={photos.length}>
              <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
                {photos.map((p, i) => (
                  <figure key={i} className="rounded-lg overflow-hidden border border-app-border bg-app-subtle">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt={p.legende || `Photo ${i + 1}`} className="w-full h-28 object-cover"
                      onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                    {p.legende && <figcaption className="text-[13px] text-app-muted p-2 truncate">{p.legende}</figcaption>}
                  </figure>
                ))}
              </div>
            </Panneau>
          )}
        </div>
      )}
    </>
  );
}
