'use client';

import { use, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import {
  FileBarChart, Download, Clock, Users, ShieldCheck, AlertTriangle, Loader2, Send, Eye, Trash2, X, Plus,
} from 'lucide-react';
import StatutBadge from '../../../components/StatutBadge';
import Modal from '../../../components/Modal';
import { GRAVITE, TYPE_INCIDENT } from '../../../components/chantier/HseKit';
import { useChantier } from '../../../components/chantier/ChantierContext';
import { chargerImage, formatImage } from '../../../components/rapports/pdfInspection';
import {
  Alerte, Champ, EnTetePage, EtatVide, GrilleKpi, Kpi, Panneau, Pastille, Progression, dateSaisie, useDroits,
} from '../../../components/app/AppKit';
import {
  STATUT_RAPPORT, statutRapport, nomPersonne, BoutonsDecision, FenetreDecision, envoyerDecision,
} from '../../../components/rapports/RapportsKit';

// Rapports de chantier : le conducteur, le chef ou l'admin génère le rapport d'une période et le soumet ;
// les chefs affectés et l'admin le valident ou le rejettent (jamais l'auteur). Contenu figé à la soumission.
// En dessous, les rapports d'inspection rattachés au chantier (formulaire, /reports).

const STATUT_LABELS  = { planifie:'Planifié', en_cours:'En cours', en_pause:'En pause', termine:'Terminé', annule:'Annulé' };
const TACHE_STATUT_LABELS = { a_faire:'À faire', en_cours:'En cours', en_attente:'En attente', termine:'Terminé' };

const SECTIONS = [
  { key: 'journal', label: 'Journal' },
  { key: 'taches', label: 'Tâches' },
  { key: 'equipe', label: 'Équipe' },
  { key: 'budget', label: 'Budget', droit: 'suivreBudget' },
  { key: 'securite', label: 'Sécurité HSE' },
  { key: 'photos', label: 'Photos' },
];

const PERIODES = [
  { label: '7 derniers jours', days: 7 },
  { label: '30 derniers jours', days: 30 },
  { label: 'Ce mois', month: true },
  { label: '3 derniers mois', days: 90 },
];

// Espaces fines du format français remplacées : la police du PDF ne les connaît pas
function fmtMontant(n, devise = 'XOF') {
  if (n === null || n === undefined) return '—';
  return `${Math.round(parseFloat(n) || 0).toLocaleString('fr-FR').replace(/[  ]/g, ' ')} ${devise}`;
}
const joursArret = (n) => `${n} jour${n > 1 ? 's' : ''} d’arrêt`;

function fmtDate(d) {
  if (!d) return '—';
  const x = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00`) : new Date(d);
  return x.toLocaleDateString('fr-FR');
}
const nom = nomPersonne;
const periodeDe = (r) => `${fmtDate(r.date_debut)} → ${fmtDate(r.date_fin)}`;
function hexToRgb(hex) {
  const h = (hex || '#2563eb').replace('#', '');
  return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)];
}

// etat : null pour un aperçu non soumis, sinon le rapport soumis (statut, auteur, décision)
async function genererPDF(data, branding, etat) {
  const { jsPDF } = await import('jspdf');
  const { autoTable } = await import('jspdf-autotable');

  const couleur = branding.couleur_principale || '#2563eb';
  const rgb = hexToRgb(couleur);
  const nomEntreprise = branding.nom || data.chantier.entreprise_nom || 'Mon Entreprise';
  const piedPage = branding.pied_page_rapport || `${nomEntreprise} — Rapport de chantier`;
  const { date_debut: dateDebut, date_fin: dateFin } = data.periode;
  const sections = data.sections || [];

  // Logo lu comme image (data URL) : jsPDF ne charge pas une adresse
  const logo = await chargerImage(branding.logo_url, { rogner: true });

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const dateGeneration = new Date(data.genere_le || Date.now()).toLocaleDateString('fr-FR', { day:'numeric', month:'long', year:'numeric' });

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
  if (logo?.dataUrl) {
    // Dans un cadre de 30 × 15 mm, proportions gardées
    const ratio = logo.w && logo.h ? logo.w / logo.h : 2;
    const lw = Math.min(30, 15 * ratio);
    try { doc.addImage(logo.dataUrl, formatImage(logo.dataUrl), 14, 8, lw, lw / ratio); } catch { /* logo illisible */ }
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
  if (data.pauses?.jours_arret > 0) {
    infoLine('Arrêts', `${joursArret(data.pauses.jours_arret)} (${data.pauses.liste.map((p) => p.libelle).join(', ')})`);
  }
  infoLine('Date génération', dateGeneration);
  if (etat) {
    infoLine('Rédigé par', nom(etat.auteur_prenom, etat.auteur_nom));
    infoLine('Validation', etat.statut === 'en_attente'
      ? 'En attente'
      : `${STATUT_RAPPORT[etat.statut].label} par ${nom(etat.validateur_prenom, etat.validateur_nom)} le ${fmtDate(etat.date_decision)}`);
  } else {
    infoLine('Validation', 'Aperçu non soumis');
  }
  y += 5;

  const sectionTitle = (title) => {
    if (y > H - 40) { doc.addPage(); y = 20; }
    doc.setFontSize(13); doc.setFont('helvetica', 'bold');
    doc.setTextColor(...rgb);
    doc.text(title, 14, y);
    doc.setTextColor(0); y += 2;
  };

  const journal = data.journal || [];
  if (sections.includes('journal') && journal.length > 0) {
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

  if (sections.includes('taches') && data.taches) {
    sectionTitle('Avancement des tâches');
    const t = data.taches.stats || {};
    autoTable(doc, {
      startY: y,
      head: [['Total', 'À faire', 'En cours', 'Terminées', 'En retard']],
      body: [[t.total||0, t.a_faire||0, t.en_cours||0, t.terminees||0, t.en_retard||0]],
      styles: { fontSize: 9, halign: 'center' },
      headStyles: { fillColor: rgb, textColor: 255 },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 4;
    if (data.taches.liste?.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [['Tâche', 'Statut', 'Avancement', 'Fin prévue']],
        body: data.taches.liste.map(t => [t.nom, TACHE_STATUT_LABELS[t.statut]||t.statut, `${Math.round(parseFloat(t.pourcentage)||0)}%`, fmtDate(t.date_fin_prevue)]),
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [100, 116, 139] },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        margin: { left: 14, right: 14 },
      });
    }
    y = doc.lastAutoTable.finalY + 10;
  }

  const equipe = data.equipe || [];
  if (sections.includes('equipe') && equipe.length > 0) {
    sectionTitle('Équipe & Présences');
    autoTable(doc, {
      startY: y,
      head: [['Prénom', 'Nom', 'Jours présents', 'Heures sur la période']],
      body: equipe.map(o => [o.prenom, o.nom, `${o.jours_presents ?? 0} j`, `${o.heures_periode ?? 0} h`]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [100, 116, 139] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 10;
  }

  if (sections.includes('budget') && data.budget) {
    sectionTitle('Budget');
    const b = data.budget;
    autoTable(doc, {
      startY: y,
      head: [['Budget prévu', 'Dépensé sur la période', 'Dépensé au total', 'Reste', 'Consommé']],
      body: [[fmtMontant(b.budget_prevu, b.devise), fmtMontant(b.depense_periode, b.devise), fmtMontant(b.depense_totale, b.devise), fmtMontant(b.reste, b.devise), `${b.pourcentage||0}%`]],
      styles: { fontSize: 9, halign: 'center' },
      headStyles: { fillColor: rgb, textColor: 255 },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 4;
    if (b.depenses?.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [['Description', 'Catégorie', 'Montant', 'Date']],
        body: b.depenses.map(d => [d.description||'—', d.categorie||'—', fmtMontant(d.montant, b.devise), fmtDate(d.date_depense)]),
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [100, 116, 139] },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        margin: { left: 14, right: 14 },
      });
    }
    y = doc.lastAutoTable.finalY + 10;
  }

  if (sections.includes('securite') && data.securite) {
    sectionTitle('Sécurité HSE');
    const s = data.securite;
    const incidents = s.incidents || [];
    autoTable(doc, {
      startY: y,
      head: [['Score HSE moyen', 'Checklists', 'Incidents sur la période']],
      body: [[s.score_hse_moyen !== null ? `${s.score_hse_moyen}%` : '—', s.nb_checklists || 0, incidents.length]],
      styles: { fontSize: 9, halign: 'center' },
      headStyles: { fillColor: rgb, textColor: 255 },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 4;
    if (incidents.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [['Date', 'Type', 'Gravité', 'Description']],
        body: incidents.map(i => [fmtDate(i.date_incident), TYPE_INCIDENT[i.type_incident]?.label || i.type_incident, GRAVITE[i.gravite]?.label || i.gravite || '—', (i.description || '—').substring(0, 120)]),
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [100, 116, 139] },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        margin: { left: 14, right: 14 },
      });
    }
  }

  addFooter();
  const slug = (data.chantier.nom || 'chantier').replace(/\s+/g, '_').substring(0, 30);
  doc.save(`rapport_${slug}_${dateDebut}_${dateFin}.pdf`);
}

/** Contenu d'un rapport (aperçu ou rapport soumis) : seules ses sections sont affichées. */
function ContenuRapport({ data, nomEntreprise }) {
  const sections = data.sections || [];
  const avec = (s) => sections.includes(s);
  const progression = Math.round(parseFloat(data.chantier.progression) || 0);
  const journal = data.journal || [];
  const photos = data.photos || [];
  const incidents = data.securite?.incidents || [];
  const scoreHse = data.securite?.score_hse_moyen ?? null;
  const b = data.budget;

  return (
    <div className="space-y-6">
      <Panneau titre={data.chantier.nom} action={<StatutBadge statut={data.chantier.statut} />}>
        <p className="text-[15px] text-app-muted mb-4">{nomEntreprise || data.chantier.entreprise_nom}</p>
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
        {data.pauses?.liste.length > 0 && (
          <div className="mt-5">
            <p className="text-[15px] font-semibold text-app-text">Arrêts sur la période : {joursArret(data.pauses.jours_arret)}</p>
            <ul className="mt-2 space-y-1 text-[15px] text-app-muted">
              {data.pauses.liste.map((p) => (
                <li key={p.debut}>
                  Du {fmtDate(p.debut)} {p.fin ? `au ${fmtDate(p.fin)} (reprise)` : '(toujours en pause)'} : {p.libelle}{p.detail ? `, ${p.detail}` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panneau>

      {avec('taches') && data.taches && (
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

      {avec('budget') && b && (
        <Panneau titre="Budget">
          <GrilleKpi colonnes="grid-cols-1 sm:grid-cols-3" className="mb-5">
            <Kpi label="Budget prévu" valeur={fmtMontant(b.budget_prevu, b.devise)} />
            <Kpi label="Dépensé sur la période" valeur={fmtMontant(b.depense_periode, b.devise)} />
            <Kpi label="Reste (total)" valeur={fmtMontant(b.reste, b.devise)} ton={b.reste < 0 ? 'alerte' : 'neutre'} />
          </GrilleKpi>
          {b.pourcentage > 0 && (
            <div>
              <div className="flex items-center justify-between text-[15px] text-app-muted mb-1.5">
                <span>Budget consommé au total</span>
                <span className={`font-data font-semibold ${b.pourcentage >= 100 ? 'text-app-danger' : 'text-app-text'}`}>{b.pourcentage} %</span>
              </div>
              <div className="h-2 w-full rounded-full bg-app-subtle border border-app-border overflow-hidden">
                <div className={`h-full ${b.pourcentage >= 100 ? 'bg-app-danger' : 'bg-app-accent'}`} style={{ width: `${Math.min(b.pourcentage, 100)}%` }} />
              </div>
            </div>
          )}
        </Panneau>
      )}

      {avec('equipe') && (data.equipe || []).length > 0 && (
        <Panneau titre="Équipe" compteur={data.equipe.length}>
          <ul className="rounded-lg border border-app-border divide-y divide-app-border">
            {data.equipe.map((o, i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="flex items-center gap-2 text-[15px] font-medium text-app-text min-w-0">
                  <Users className="w-4 h-4 text-app-faint shrink-0" aria-hidden="true" />
                  <span className="truncate">{o.prenom} {o.nom}</span>
                </span>
                <span className="font-data text-[13px] text-app-muted shrink-0">
                  {o.jours_presents ?? 0} j · <span className="text-app-text font-medium">{o.heures_periode ?? 0} h</span>
                </span>
              </li>
            ))}
          </ul>
        </Panneau>
      )}

      {avec('securite') && data.securite && (
        <Panneau titre="Sécurité HSE">
          <GrilleKpi colonnes="grid-cols-1 sm:grid-cols-3" className={incidents.length > 0 ? 'mb-5' : ''}>
            <Kpi label="Score HSE moyen" valeur={scoreHse !== null ? `${scoreHse} %` : '—'} ton={scoreHse === null ? 'neutre' : scoreHse >= 80 ? 'ok' : scoreHse < 50 ? 'alerte' : 'neutre'} icone={ShieldCheck} />
            <Kpi label="Checklists sur la période" valeur={data.securite.nb_checklists || 0} />
            <Kpi label="Incidents sur la période" valeur={incidents.length} ton={incidents.length > 0 ? 'alerte' : 'neutre'} />
          </GrilleKpi>
          {incidents.length > 0 && (
            <ul className="rounded-lg border border-app-border divide-y divide-app-border">
              {incidents.map((inc, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-3">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] text-app-text font-medium">{TYPE_INCIDENT[inc.type_incident]?.label || inc.type_incident}</span>
                    {inc.description && <span className="block text-[15px] text-app-muted truncate">{inc.description}</span>}
                  </span>
                  <span className="font-data text-[13px] text-app-muted shrink-0">{fmtDate(inc.date_incident)}</span>
                  <Pastille ton={GRAVITE[inc.gravite]?.ton || 'neutre'}>{GRAVITE[inc.gravite]?.label || inc.gravite || '—'}</Pastille>
                </li>
              ))}
            </ul>
          )}
        </Panneau>
      )}

      {avec('journal') && journal.length > 0 && (
        <Panneau titre="Journal de chantier" compteur={journal.length}>
          <ul className="rounded-lg border border-app-border divide-y divide-app-border">
            {journal.map((j, i) => (
              <li key={i} className="px-4 py-3">
                <div className="flex items-center gap-3 mb-1">
                  <Clock className="w-4 h-4 text-app-faint" aria-hidden="true" />
                  <span className="text-[15px] font-semibold text-app-text">{fmtDate(j.date_journal)}</span>
                  {j.meteo && <span className="font-data text-[13px] text-app-muted">{j.meteo}</span>}
                </div>
                {(j.travaux_realises || j.resume) && <p className="text-[15px] text-app-muted">{j.travaux_realises || j.resume}</p>}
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

      {avec('photos') && photos.length > 0 && (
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
  );
}

export default function RapportsChantierPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  // L'adresse porte le numéro du chantier ; les rapports d'inspection le désignent par son identifiant
  const idChantier = useChantier().chantier?.id_chantier;
  const { data: session } = useSession();
  const peut = useDroits();
  const moi = Number(session?.user?.id);

  const [rapports, setRapports]   = useState([]);
  const [chargement, setChargement] = useState(true);
  const [dateDebut, setDateDebut] = useState(() => dateSaisie(new Date(Date.now() - 7 * 86400000)));
  const [dateFin, setDateFin]     = useState(() => dateSaisie(new Date()));
  const [sections, setSections]   = useState({ journal: true, taches: true, equipe: true, budget: true, securite: true, photos: true });
  // Rapport affiché : aperçu (rapport null) ou rapport soumis
  const [affiche, setAffiche]     = useState(null);
  const [loading, setLoading]     = useState(false);
  const [envoi, setEnvoi]         = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [error, setError]         = useState('');
  const [succes, setSucces]       = useState('');
  const [decision, setDecision]   = useState(null); // { rapport, type: 'valide' | 'rejete' }
  const [enCours, setEnCours]     = useState(false);
  const [inspections, setInspections] = useState([]);
  const [aSupprimer, setASupprimer] = useState(null);
  // L'administrateur valide son rapport en le soumettant : confirmation avant (un rapport validé ne se supprime plus)
  const valideDirect = peut('rapportValideASoumission');
  const [confirmerValidation, setConfirmerValidation] = useState(false);
  // La couleur de l'entreprise ne sert qu'au PDF : l'écran garde les couleurs de l'app
  const [branding, setBranding]   = useState({ couleur_principale: '#2563eb', nom: '', logo_url: '', pied_page_rapport: '' });

  const sectionsVisibles = SECTIONS.filter((s) => !s.droit || peut(s.droit));

  const chargerRapports = useCallback(async () => {
    try {
      const res = await fetch(`/api/chantiers/${id}/rapports`);
      // Réponse illisible (page d'erreur HTML du serveur) : message clair plutôt que « Unexpected token '<' »
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Les rapports n’ont pas pu être chargés. Rechargez la page.');
      setRapports(json.data);
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setChargement(false);
    }
  }, [id]);

  useEffect(() => {
    if (!peut('redigerRapport')) return;
    chargerRapports();
    fetch('/api/parametres')
      .then((r) => r.json())
      .then((json) => { if (json.success && json.data) setBranding(json.data); })
      .catch(() => {});
  }, [id, peut, chargerRapports]);

  // Rapports d'inspection du chantier, une fois son identifiant connu (en-tête chargé)
  useEffect(() => {
    if (!peut('redigerRapport') || !idChantier) return;
    fetch(`/api/reports?chantier=${idChantier}`)
      .then((r) => r.json())
      .then((json) => { if (json.success) setInspections(json.data); })
      .catch(() => {});
  }, [idChantier, peut]);

  // Un aperçu ne vaut que pour la période et les sections choisies : le modifier l'efface
  const changerPeriode = (debut, fin) => {
    setDateDebut(debut); setDateFin(fin);
    if (affiche && !affiche.rapport) setAffiche(null);
  };
  const changerSection = (key, valeur) => {
    setSections((p) => ({ ...p, [key]: valeur }));
    if (affiche && !affiche.rapport) setAffiche(null);
  };

  const genererApercu = async () => {
    if (!dateDebut || !dateFin) return;
    if (dateDebut > dateFin) { setError('La date de début doit précéder la date de fin.'); return; }
    const choisies = sectionsVisibles.filter((s) => sections[s.key]).map((s) => s.key);
    if (!choisies.length) { setError('Choisissez au moins une section.'); return; }
    setLoading(true); setError(''); setSucces(''); setAffiche(null);
    try {
      const res  = await fetch(`/api/chantiers/${id}/rapports/apercu?dateDebut=${dateDebut}&dateFin=${dateFin}&sections=${choisies.join(',')}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'L’aperçu n’a pas pu être généré. Réessayez.');
      setAffiche({ data: json.data, rapport: null });
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setLoading(false);
    }
  };

  // La soumission reprend la période et les sections de l'aperçu affiché ; le serveur relit les données
  const soumettre = async () => {
    if (!affiche || affiche.rapport) return;
    const { periode, sections: retenues } = affiche.data;
    setEnvoi(true); setError(''); setSucces('');
    try {
      const res = await fetch(`/api/chantiers/${id}/rapports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date_debut: periode.date_debut,
          date_fin: periode.date_fin,
          sections: Object.fromEntries(retenues.map((s) => [s, true])),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Le rapport n’a pas pu être soumis.');
      const { valideurs, valideurs_prevenus: prevenus, statut } = json.data;
      setSucces(statut === 'valide' ? 'Rapport validé.' : valideurs === 0
        ? 'Rapport soumis. Aucun chef affecté ni administrateur ne peut encore le valider.'
        : prevenus === valideurs
          ? `Rapport soumis à validation. ${valideurs > 1 ? `Les ${valideurs} validateurs ont été prévenus` : 'Le validateur a été prévenu'} par email.`
          : 'Rapport soumis à validation. L’email aux validateurs n’a pas pu être envoyé à tous.');
      setAffiche(null);
      await chargerRapports();
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setEnvoi(false);
      setConfirmerValidation(false);
    }
  };

  // Après une décision, le rapport ouvert est relu sans effacer le message de réussite
  const voir = async (rapport, { garderMessages = false } = {}) => {
    setLoading(true);
    if (!garderMessages) { setError(''); setSucces(''); }
    try {
      const res = await fetch(`/api/chantiers/${id}/rapports/${rapport.id_rapport_chantier}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Le rapport n’a pas pu être chargé.');
      setAffiche({ data: json.data.contenu, rapport: json.data });
      if (!garderMessages) document.getElementById('rapport-affiche')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setLoading(false);
    }
  };

  const telechargerPDF = async () => {
    if (!affiche) return;
    setPdfLoading(true);
    try { await genererPDF(affiche.data, branding, affiche.rapport); }
    catch (err) { setError('Erreur PDF : ' + (err.message || '')); }
    finally { setPdfLoading(false); }
  };

  const peutValider = (r) => peut('validerRapport') && r.statut === 'en_attente' && Number(r.id_auteur) !== moi;
  const peutSupprimer = (r) => Number(r.id_auteur) === moi && r.statut !== 'valide';

  // Erreur levée : affichée dans la fenêtre de décision, qui reste ouverte
  const decider = async (commentaire) => {
    const traite = decision.rapport.id_rapport_chantier;
    const message = await envoyerDecision(`/api/chantiers/${id}/rapports/${traite}`, 'PUT', decision.type, commentaire);
    setError(''); setSucces(message);
    setDecision(null);
    await chargerRapports();
    if (affiche?.rapport?.id_rapport_chantier === traite) await voir({ id_rapport_chantier: traite }, { garderMessages: true });
  };

  const confirmerSuppression = async () => {
    setEnCours(true);
    try {
      const res = await fetch(`/api/chantiers/${id}/rapports/${aSupprimer.id_rapport_chantier}`, { method: 'DELETE' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Le rapport n’a pas pu être supprimé.');
      if (affiche?.rapport?.id_rapport_chantier === aSupprimer.id_rapport_chantier) setAffiche(null);
      setASupprimer(null);
      setSucces('Rapport supprimé.');
      await chargerRapports();
    } catch (err) {
      setASupprimer(null);
      setError(err.message || 'Erreur inattendue');
    } finally {
      setEnCours(false);
    }
  };

  const setRaccourci = (days, month = false) => {
    const fin = new Date();
    const debut = month ? new Date(fin.getFullYear(), fin.getMonth(), 1) : new Date(Date.now() - days * 86400000);
    changerPeriode(dateSaisie(debut), dateSaisie(fin));
  };

  if (session && !peut('redigerRapport')) {
    return <EtatVide icone={FileBarChart} titre="Rapports réservés" texte="Les rapports de chantier sont rédigés par l’administrateur, le chef de chantier ou le conducteur de travaux." />;
  }

  const boutonsDecision = (r) => peutValider(r) && (
    <BoutonsDecision onDecider={(type) => setDecision({ rapport: r, type })} />
  );

  const soumis = affiche?.rapport;

  return (
    <>
      <EnTetePage titre="Rapports" description="Générez le rapport d’une période, vérifiez l’aperçu, puis soumettez-le : un chef du chantier ou l’administrateur le valide." />

      {error && <div className="mb-6"><Alerte>{error}</Alerte></div>}
      {succes && <div className="mb-6"><Alerte ton="succes">{succes}</Alerte></div>}

      <Panneau titre="Rapports de période" compteur={rapports.length} className="mb-6" corps={false}>
        {chargement ? (
          <p className="px-5 py-4 text-[15px] text-app-muted">Chargement…</p>
        ) : rapports.length === 0 ? (
          <p className="px-5 py-4 text-[15px] text-app-muted">Aucun rapport soumis pour ce chantier.</p>
        ) : (
          <ul className="divide-y divide-app-border">
            {rapports.map((r) => {
              const st = STATUT_RAPPORT[r.statut] || STATUT_RAPPORT.en_attente;
              const ouvert = soumis?.id_rapport_chantier === r.id_rapport_chantier;
              return (
                <li key={r.id_rapport_chantier} className={`flex flex-col lg:flex-row lg:items-center gap-3 px-5 py-4 ${ouvert ? 'bg-app-subtle' : ''}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-data text-[15px] font-semibold text-app-text">{periodeDe(r)}</span>
                      <Pastille ton={st.ton}>{st.court}</Pastille>
                    </div>
                    <p className="mt-1 text-[15px] text-app-muted">
                      Soumis par {nom(r.auteur_prenom, r.auteur_nom)} le {fmtDate(r.created_at)}
                      {r.statut !== 'en_attente' && ` · ${st.label} par ${nom(r.validateur_prenom, r.validateur_nom)} le ${fmtDate(r.date_decision)}`}
                    </p>
                    {r.statut === 'rejete' && r.commentaire && (
                      <p className="mt-1 text-[15px] text-app-danger whitespace-pre-wrap">Motif : {r.commentaire}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button type="button" onClick={() => voir(r)} className="btn btn-soft">
                      <Eye className="w-4 h-4" aria-hidden="true" /> Voir
                    </button>
                    {boutonsDecision(r)}
                    {peutSupprimer(r) && (
                      <button type="button" onClick={() => setASupprimer(r)} aria-label={`Supprimer le rapport ${periodeDe(r)}`}
                        className="w-10 h-10 shrink-0 rounded-lg flex items-center justify-center text-app-danger hover:bg-app-danger-soft transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent">
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panneau>

      <Panneau titre="Rapports d’inspection" compteur={inspections.length} className="mb-6" corps={false}
        action={(
          <Link href={`/reports/new?chantier=${idChantier || ''}`} className="btn btn-soft">
            <Plus className="w-4 h-4" aria-hidden="true" /> Nouvelle inspection
          </Link>
        )}>
        {inspections.length === 0 ? (
          <p className="px-5 py-4 text-[15px] text-app-muted">Aucun rapport d’inspection pour ce chantier.</p>
        ) : (
          <ul className="divide-y divide-app-border">
            {inspections.map((r) => {
              const st = statutRapport(r.statut);
              return (
                <li key={r.id_rapport} className="flex flex-col sm:flex-row sm:items-center gap-3 px-5 py-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-data text-[15px] font-semibold text-app-text">N° {r.numero_rapport || '—'}</span>
                      <Pastille ton={st.ton}>{st.court}</Pastille>
                    </div>
                    <p className="mt-1 text-[15px] text-app-muted">
                      Visite du {fmtDate(r.date_visite)} · rédigé par {nom(r.auteur_prenom, r.auteur_nom)}
                    </p>
                  </div>
                  <Link href={`/reports/${r.id_rapport}`} className="btn btn-soft shrink-0">
                    <Eye className="w-4 h-4" aria-hidden="true" /> Voir
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panneau>

      <Panneau titre="Nouveau rapport de période" className="mb-6">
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
            <input id="ra-debut" type="date" value={dateDebut} max={dateFin} onChange={(e) => changerPeriode(e.target.value, dateFin)} className="input-neu" />
          </Champ>
          <Champ label="Date de fin" htmlFor="ra-fin">
            <input id="ra-fin" type="date" value={dateFin} min={dateDebut} onChange={(e) => changerPeriode(dateDebut, e.target.value)} className="input-neu" />
          </Champ>
        </div>

        <fieldset className="mb-6">
          <legend className="input-neu-label mb-2">Sections à inclure</legend>
          <div className="flex flex-wrap gap-2">
            {sectionsVisibles.map(({ key, label }) => (
              <label key={key} className={`flex items-center gap-2 h-10 cursor-pointer rounded-lg border px-3.5 text-[14px] font-medium transition-colors ${sections[key] ? 'border-app-accent bg-app-accent-soft text-app-text' : 'border-app-border-strong bg-app-surface text-app-muted hover:bg-app-hover'}`}>
                <input type="checkbox" checked={sections[key]}
                  onChange={(e) => changerSection(key, e.target.checked)}
                  className="w-4 h-4 accent-[var(--app-accent)]" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <button type="button" onClick={genererApercu} disabled={loading || !dateDebut || !dateFin} className="btn btn-primary">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <FileBarChart className="w-4 h-4" aria-hidden="true" />}
          {loading ? 'Chargement…' : 'Générer l’aperçu'}
        </button>
      </Panneau>

      {!affiche && !loading && (
        <EtatVide icone={FileBarChart} titre="Aucun rapport affiché" texte="Générez l’aperçu d’une période, ou ouvrez un rapport soumis." />
      )}

      {affiche && (
        <div id="rapport-affiche" className="space-y-6 scroll-mt-4">
          <div className="rounded-xl border border-app-border bg-app-surface p-5 flex flex-col lg:flex-row lg:items-center gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[17px] font-semibold text-app-text">
                  {soumis ? 'Rapport soumis' : 'Aperçu'} · <span className="font-data">{periodeDe(affiche.data.periode)}</span>
                </h3>
                {soumis
                  ? <Pastille ton={STATUT_RAPPORT[soumis.statut].ton}>{STATUT_RAPPORT[soumis.statut].label}</Pastille>
                  : <Pastille>Non soumis</Pastille>}
              </div>
              <p className="mt-1 text-[15px] text-app-muted">
                {soumis
                  ? <>Rédigé par {nom(soumis.auteur_prenom, soumis.auteur_nom)} le {fmtDate(soumis.created_at)}
                      {soumis.statut !== 'en_attente' && <> · {STATUT_RAPPORT[soumis.statut].label} par {nom(soumis.validateur_prenom, soumis.validateur_nom)} le {fmtDate(soumis.date_decision)}</>}</>
                  : 'Vérifiez le contenu : une fois soumis, il est figé et ne suit plus les modifications du chantier.'}
              </p>
              {soumis?.commentaire && (
                <p className={`mt-2 text-[15px] whitespace-pre-wrap ${soumis.statut === 'rejete' ? 'text-app-danger' : 'text-app-text'}`}>
                  {soumis.statut === 'rejete' ? 'Motif du rejet' : 'Commentaire'} : {soumis.commentaire}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button type="button" onClick={telechargerPDF} disabled={pdfLoading} className="btn btn-soft">
                {pdfLoading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Download className="w-4 h-4" aria-hidden="true" />}
                {pdfLoading ? 'Génération…' : 'Télécharger le PDF'}
              </button>
              {soumis ? boutonsDecision(soumis) : (
                <button type="button" onClick={valideDirect ? () => setConfirmerValidation(true) : soumettre} disabled={envoi} className="btn btn-primary">
                  {envoi ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Send className="w-4 h-4" aria-hidden="true" />}
                  {envoi ? 'Envoi…' : valideDirect ? 'Valider le rapport' : 'Soumettre à validation'}
                </button>
              )}
              <button type="button" onClick={() => setAffiche(null)} aria-label="Fermer le rapport"
                className="w-10 h-10 shrink-0 rounded-lg flex items-center justify-center text-app-muted hover:bg-app-hover transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <ContenuRapport data={affiche.data} nomEntreprise={branding.nom} />
        </div>
      )}

      <FenetreDecision
        type={decision?.type}
        resume={decision && `${periodeDe(decision.rapport)} · rédigé par ${nom(decision.rapport.auteur_prenom, decision.rapport.auteur_nom)}`}
        onFermer={() => setDecision(null)}
        onConfirmer={decider}
      />

      <Modal isOpen={confirmerValidation} onClose={() => !envoi && setConfirmerValidation(false)} title="Valider le rapport" size="sm">
        <p className="text-[15px] text-app-text">
          Le rapport <strong className="font-semibold font-data">{affiche?.data?.periode && `${fmtDate(affiche.data.periode.date_debut)} → ${fmtDate(affiche.data.periode.date_fin)}`}</strong> sera
          enregistré comme validé. Il ne pourra plus être supprimé : vérifiez l’aperçu avant de valider.
        </p>
        <div className="flex justify-end gap-3 mt-6">
          <button type="button" onClick={() => setConfirmerValidation(false)} disabled={envoi} className="btn btn-soft">Annuler</button>
          <button type="button" onClick={soumettre} disabled={envoi} className="btn btn-primary">{envoi ? 'Validation…' : 'Valider'}</button>
        </div>
      </Modal>

      <Modal isOpen={!!aSupprimer} onClose={() => !enCours && setASupprimer(null)} title="Supprimer le rapport" size="sm">
        <p className="text-[15px] text-app-text">
          Le rapport <strong className="font-semibold font-data">{aSupprimer && periodeDe(aSupprimer)}</strong> sera supprimé définitivement.
        </p>
        <div className="flex justify-end gap-3 mt-6">
          <button type="button" onClick={() => setASupprimer(null)} disabled={enCours} className="btn btn-soft">Annuler</button>
          <button type="button" onClick={confirmerSuppression} disabled={enCours} className="btn btn-danger">{enCours ? 'Suppression…' : 'Supprimer'}</button>
        </div>
      </Modal>
    </>
  );
}
