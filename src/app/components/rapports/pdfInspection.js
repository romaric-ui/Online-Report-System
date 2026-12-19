// PDF d'un rapport d'inspection (formulaire de ReportForm, tel que renvoyé par versFormulaire).
// Repris de l'ancien PdfGenerator (supprimé dans 1fb3008), aux couleurs de l'entreprise (Paramètres :
// nom, logo, couleur, adresse, pied de page) au lieu de l'adresse et du copyright SGTEC écrits en dur.

const BADGES = {
  reserve: { image: '/reserve-removebg.png', texte: 'RÉSERVÉ', fond: [255, 243, 205], bord: [234, 179, 8], encre: [161, 98, 7] },
  observation: { image: '/observation-removebg.png', texte: 'AVEC OBSERVATION', fond: [219, 234, 254], bord: [59, 130, 246], encre: [30, 64, 175] },
};

// Couleurs de la colonne Avis des tableaux
const AVIS = {
  'satisfaisant':     { encre: [22, 163, 74], fond: [220, 255, 228] },
  'avec réserve':     { encre: [220, 38, 38], fond: [255, 228, 230] },
  'avec observation': { encre: [217, 119, 6], fond: [255, 243, 219] },
  'neutre':           { encre: [82, 82, 82], fond: [233, 233, 233] },
};

function enRgb(hex, defaut = [14, 78, 173]) {
  if (!/^#[0-9A-Fa-f]{6}$/.test(hex || '')) return defaut;
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

export const formatImage = (dataUrl) => (String(dataUrl).startsWith('data:image/png') ? 'PNG' : 'JPEG');

const dateFr = (d) => {
  if (!d) return '—';
  const x = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00`) : new Date(d);
  return Number.isNaN(x.getTime()) ? String(d) : x.toLocaleDateString('fr-FR');
};

function blobEnDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// Image du site (logo de l'entreprise, badge de phase) en data URL avec ses dimensions ; null si absente.
// Partagée avec le PDF du rapport de chantier (rapport-auto).
export async function chargerImage(adresse, { rogner = false } = {}) {
  if (!adresse) return null;
  try {
    const res = await fetch(adresse);
    if (!res.ok) return null;
    let dataUrl = await blobEnDataUrl(await res.blob());
    if (!/^data:image\/(png|jpe?g)/.test(dataUrl)) return null;
    if (rogner) dataUrl = await rognerBords(dataUrl);
    const dims = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
    return { dataUrl, ...(dims || {}) };
  } catch {
    return null;
  }
}

// Retire les marges blanches ou transparentes autour d'un logo
function rognerBords(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, w, h);
        const fond = (x, y) => {
          const i = (y * w + x) * 4;
          return data[i + 3] < 15 || (data[i] > 235 && data[i + 1] > 235 && data[i + 2] > 235);
        };
        const ligneVide = (y) => { for (let x = 0; x < w; x++) if (!fond(x, y)) return false; return true; };
        const colonneVide = (x, haut, bas) => { for (let y = haut; y <= bas; y++) if (!fond(x, y)) return false; return true; };
        let haut = 0; while (haut < h && ligneVide(haut)) haut++;
        let bas = h - 1; while (bas > haut && ligneVide(bas)) bas--;
        let gauche = 0; while (gauche < w && colonneVide(gauche, haut, bas)) gauche++;
        let droite = w - 1; while (droite > gauche && colonneVide(droite, haut, bas)) droite--;
        if (droite <= gauche || bas <= haut) return resolve(dataUrl);
        const out = document.createElement('canvas');
        out.width = droite - gauche + 1; out.height = bas - haut + 1;
        out.getContext('2d').drawImage(img, gauche, haut, out.width, out.height, 0, 0, out.width, out.height);
        resolve(out.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function decouper(texte, max = 60) {
  const lignes = [];
  let ligne = '';
  for (const mot of String(texte || '').split(/\s+/)) {
    const essai = ligne ? `${ligne} ${mot}` : mot;
    if (essai.length > max && ligne) { lignes.push(ligne); ligne = mot; } else ligne = essai;
  }
  if (ligne) lignes.push(ligne);
  return lignes;
}

/**
 * Génère et télécharge le PDF.
 * @param {object} r - formulaire du rapport (versFormulaire)
 * @param {object} options.branding - paramètres de l'entreprise (/api/parametres), vide pour un particulier
 * @param {object|null} options.validation - { statut, validateur, date } pour un rapport d'entreprise
 * @param {string} options.etabliLe - date de création ou de dernière modification
 */
export async function telechargerPdfInspection(r, { branding = {}, validation = null, etabliLe = null } = {}) {
  const { jsPDF } = await import('jspdf');
  const { autoTable } = await import('jspdf-autotable');

  const badge = BADGES[r.phaseBadge] || null;
  const [logo, imageBadge] = await Promise.all([
    chargerImage(branding.logo_url, { rogner: true }),
    badge ? chargerImage(badge.image) : null,
  ]);

  const couleur = enRgb(branding.couleur_principale);
  const nomEntreprise = r.entreprise || branding.nom || '';
  const coordonnees = [branding.adresse, [branding.telephone, branding.email_contact].filter(Boolean).join(' · ')].filter(Boolean);
  const piedPage = branding.pied_page_rapport || nomEntreprise;

  const A4_L = 210;
  const A4_H = 297;
  const marge = 20;
  const GARDE_BAS = 32;
  const HAUT_CONTENU = 35;
  const INTERLIGNE = 11;
  const LIGNE_INFO = 9;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  // --- PAGE DE GARDE ---
  if (logo?.dataUrl) {
    let lw = 50; let lh = 25;
    if (logo.w && logo.h) {
      const ratio = logo.w / logo.h;
      if (lw / lh > ratio) lw = lh * ratio; else lh = lw / ratio;
    }
    try { doc.addImage(logo.dataUrl, formatImage(logo.dataUrl), (A4_L - lw) / 2, 12, lw, lh); } catch { /* logo illisible */ }
  }

  doc.setTextColor(0, 0, 0);
  if (nomEntreprise) {
    doc.setFontSize(12); doc.setFont(undefined, 'bold');
    doc.text(nomEntreprise.toUpperCase(), A4_L / 2, 55, { align: 'center' });
  }
  doc.setFont(undefined, 'normal'); doc.setFontSize(11);
  coordonnees.forEach((l, i) => doc.text(l, A4_L / 2, 61 + i * 5, { align: 'center' }));

  let y = 80;
  const etabli = dateFr(etabliLe || new Date().toISOString());
  const infos = [
    ['N° Affaire:', r.noAffaire],
    ['N° Rapport:', r.noRapport],
    ['Intervenant:', r.intervenant || (r.intervenants || []).join(', ')],
    ["Date d'Intervention:", dateFr(r.dateIntervention)],
    ['Rapport établi le:', etabli],
  ];
  if (validation) {
    const etat = validation.statut === 'valide'
      ? `Validé par ${validation.validateur} le ${dateFr(validation.date)}`
      : validation.statut === 'rejete' ? 'Rejeté' : 'En attente de validation';
    infos.push(['Validation:', etat]);
  }
  doc.setFontSize(12);
  for (const [libelle, valeur] of infos) {
    doc.setFont(undefined, 'bold'); doc.text(libelle, marge, y);
    doc.setFont(undefined, 'normal'); doc.text(String(valeur || '—'), marge + 42, y);
    y += 9;
  }

  y += 6;
  doc.setFontSize(16); doc.setFont(undefined, 'bold'); doc.setTextColor(...couleur);
  doc.text(["RAPPORT D'INVESTIGATION AUDIT DE CLOS COUVERT:", 'INVESTIGATION DE CHANTIER'], A4_L / 2, y, { align: 'center' });
  y += 19;
  doc.setFontSize(12);
  doc.text(`Phase: ${r.phase || '—'}`, A4_L / 2, y, { align: 'center' });

  if (badge) {
    const taille = 20;
    const bx = A4_L - marge - taille - 4;
    if (imageBadge?.dataUrl) {
      try { doc.addImage(imageBadge.dataUrl, formatImage(imageBadge.dataUrl), bx, y - taille + 8, taille, taille); } catch { /* badge illisible */ }
    } else {
      doc.setFontSize(10);
      const largeur = doc.getTextWidth(badge.texte) + 8;
      const bxTexte = Math.max(marge, bx - Math.max(0, largeur - taille));
      doc.setDrawColor(...badge.bord); doc.setFillColor(...badge.fond);
      doc.roundedRect(bxTexte, y - 3, largeur, 8, 1.5, 1.5, 'FD');
      doc.setTextColor(...badge.encre);
      doc.text(badge.texte, bxTexte + largeur / 2, y + 2.8, { align: 'center' });
    }
  }
  doc.setTextColor(0, 0, 0);

  // Photo de couverture et coordonnées de l'ouvrage, en bas de la page de garde
  const boiteY = A4_H - 112;
  const boiteL = 72;
  const boiteH = 48;
  if (r.coverImage) {
    try {
      const ratio = r.coverImageWidth && r.coverImageHeight ? r.coverImageWidth / r.coverImageHeight : 4 / 3;
      let iw = boiteL; let ih = iw / ratio;
      if (ih > boiteH) { ih = boiteH; iw = ih * ratio; }
      doc.addImage(r.coverImage, formatImage(r.coverImage), marge + (boiteL - iw) / 2, boiteY + (boiteH - ih) / 2, iw, ih);
    } catch {
      doc.rect(marge, boiteY, boiteL, boiteH);
    }
  } else {
    doc.setDrawColor(0, 0, 0); doc.rect(marge, boiteY, boiteL, boiteH);
    doc.setFontSize(9); doc.text('Image', marge + boiteL / 2, boiteY + boiteH / 2, { align: 'center' });
  }

  const droite = A4_L - marge;
  const pas = (boiteH - 6) / 3;
  const ouvrage = [
    ['Centre de Travaux:', r.centreTravaux],
    ['Maître d’ouvrage:', r.maitreOuvrage],
    ['Adresse:', r.adresseOuvrage],
    ['Propriétaire:', r.proprietaire],
  ];
  doc.setFontSize(12);
  ouvrage.forEach(([libelle, valeur], i) => {
    const ly = boiteY + 3 + i * pas;
    if (i === 3) doc.setTextColor(22, 163, 74);
    doc.setFont(undefined, 'bold'); doc.text(libelle, droite - 45, ly, { align: 'right' });
    doc.setFont(undefined, 'normal'); doc.text(String(valeur || '—'), droite, ly, { align: 'right' });
  });
  doc.setTextColor(0, 0, 0);

  const piedGarde = A4_H - 20;
  doc.setDrawColor(...couleur); doc.setLineWidth(1);
  doc.line(marge, piedGarde, A4_L - marge, piedGarde);
  if (piedPage) {
    doc.setFontSize(9); doc.setTextColor(120, 120, 120);
    doc.text(decouper(piedPage, 70), A4_L / 2, piedGarde + 8, { align: 'center' });
  }

  // --- PAGES DE CONTENU ---
  doc.addPage('a4', 'p');
  let cy = HAUT_CONTENU;

  const place = (besoin = 30) => {
    if (cy + besoin > A4_H - GARDE_BAS) { doc.addPage('a4', 'p'); cy = HAUT_CONTENU; }
  };

  // Texte justifié avec saut de page
  const texteJustifie = (texte, x, depart, largeur, interligne = 5.5) => {
    let ty = depart;
    const paragraphes = String(texte || '—').split(/\n+/);
    paragraphes.forEach((para, p) => {
      const lignes = doc.splitTextToSize(para, largeur);
      lignes.forEach((ligne, i) => {
        if (ty + interligne > A4_H - 30) { doc.addPage(); ty = HAUT_CONTENU; }
        const mots = ligne.split(' ');
        if (i === lignes.length - 1 || mots.length === 1) {
          doc.text(ligne, x, ty);
        } else {
          const extra = Math.max(0, largeur - doc.getTextWidth(ligne)) / (mots.length - 1);
          let tx = x;
          for (const mot of mots) {
            doc.text(mot, tx, ty);
            tx += doc.getTextWidth(mot) + doc.getTextWidth(' ') + extra;
          }
        }
        ty += interligne;
      });
      if (p < paragraphes.length - 1) ty += interligne * 0.5;
    });
    return ty;
  };

  const titre = (texte) => {
    place(24);
    doc.setTextColor(...couleur); doc.setFontSize(14); doc.setFont(undefined, 'bold');
    doc.text(texte, marge, cy + 10);
    doc.setTextColor(0, 0, 0);
  };

  const section = (texte, contenu) => {
    titre(texte);
    if (contenu) {
      doc.setFontSize(10); doc.setFont(undefined, 'normal');
      cy = texteJustifie(contenu, marge, cy + 24, A4_L - marge * 2, INTERLIGNE) + 10;
    } else {
      cy += 24;
    }
  };

  section('OBJECTIF ET LIMITE DE LA PRESTATION', r.objectifLimites);

  titre('DÉROULEMENT DE LA VISITE');
  cy += 24;
  const lignesVisite = [
    [`La visite Phase ${r.phase || '—'} s'est déroulée le`, dateFr(r.dateIntervention)],
    ['Personne rencontrée lors de la visite', r.personneRencontree || 'absence de personne'],
    ['Le représentant du bureau était', r.representantSgtec || '—'],
  ];
  doc.setFontSize(12);
  for (const [libelle, valeur] of lignesVisite) {
    if (cy + LIGNE_INFO + 4 > A4_H - 25) { doc.addPage('a4', 'p'); cy = HAUT_CONTENU; }
    doc.setFont(undefined, 'bold');
    doc.text(`${libelle}:`, marge, cy);
    const vx = marge + Math.max(85, doc.getTextWidth(`${libelle}:`) + 3);
    doc.setFont(undefined, 'normal');
    const lignes = doc.splitTextToSize(String(valeur), A4_L - vx - marge);
    doc.text(lignes, vx, cy);
    cy += Math.max(LIGNE_INFO, lignes.length * LIGNE_INFO) + 4;
  }
  cy += 4;

  place(LIGNE_INFO);
  doc.setTextColor(...couleur); doc.setFontSize(12); doc.setFont(undefined, 'bold');
  doc.text(`RAPPORT D'INVESTIGATION -PHASE ${r.phase || '—'}-`, marge, cy);
  doc.setTextColor(0, 0, 0);
  cy += 10;

  // Tableau avec colonne Avis colorée et colonne Photo (miniature)
  const tableau = (lignes, colonnes, intro) => {
    if (!lignes.length) return;
    place(40);
    doc.setFontSize(9); doc.setTextColor(60, 60, 60);
    const introLignes = doc.splitTextToSize(intro, A4_L - marge * 2);
    doc.text(introLignes, marge, cy + 4);
    cy += introLignes.length * 5 + 6;
    doc.setTextColor(0, 0, 0);
    const iAvis = colonnes.findIndex((c) => c.cle === 'avis');
    const iPhoto = colonnes.findIndex((c) => c.cle === 'photo');
    autoTable(doc, {
      startY: cy,
      head: [colonnes.map((c) => c.titre)],
      body: lignes.map((l) => colonnes.map((c) => (c.cle === 'photo' ? '' : (c.cle === 'chapitre' ? String(l.chapitre || '').toUpperCase() : l[c.cle] || '')))),
      theme: 'grid',
      styles: { fontSize: 9, cellPadding: 3, minCellHeight: 16, lineColor: [200, 200, 200], lineWidth: 0.1, valign: 'middle' },
      headStyles: { fillColor: couleur, textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
      alternateRowStyles: { fillColor: [245, 245, 245] },
      columnStyles: colonnes.reduce((o, c, i) => { o[i] = { cellWidth: c.largeur, halign: c.cle === 'commentaire' ? 'left' : 'center' }; return o; }, {}),
      margin: { left: marge, right: marge, bottom: GARDE_BAS },
      willDrawCell: (d) => {
        if (d.section !== 'body' || d.column.index !== iAvis) return;
        const avis = AVIS[String(lignes[d.row.index]?.avis || '').toLowerCase()];
        if (!avis) { doc.setTextColor(0, 0, 0); return; }
        doc.setTextColor(...avis.encre);
        doc.setFillColor(...avis.fond);
        const { x, y: cyl, width, height } = d.cell;
        doc.roundedRect(x + 0.5, cyl + 0.5, width - 1, height - 1, 2, 2, 'F');
      },
      didDrawCell: (d) => {
        if (d.section !== 'body' || d.column.index !== iPhoto) return;
        const l = lignes[d.row.index] || {};
        if (!l.photo) return;
        try {
          const maxW = Math.min(20, d.cell.width - 2);
          const maxH = Math.min(18, d.cell.height - 2);
          let w = Math.min(maxW, maxH, 16); let h = w;
          if (l.photoWidth && l.photoHeight) {
            const ratio = l.photoWidth / l.photoHeight;
            if (ratio >= 1) { w = maxW; h = Math.min(maxH, maxW / ratio); } else { h = maxH; w = Math.min(maxW, maxH * ratio); }
          }
          doc.addImage(l.photo, formatImage(l.photo), d.cell.x + (d.cell.width - w) / 2, d.cell.y + (d.cell.height - h) / 2, w, h);
        } catch { /* photo illisible */ }
      },
    });
    cy = (doc.lastAutoTable?.finalY || cy) + 10;
  };

  tableau(r.investigationPoints || [], [
    { titre: 'Chapitre', cle: 'chapitre', largeur: 28 },
    { titre: 'Moyen de\ncontrôle', cle: 'moyen', largeur: 25 },
    { titre: 'Avis', cle: 'avis', largeur: 24 },
    { titre: 'Commentaire', cle: 'commentaire', largeur: 54 },
    { titre: 'Photo/Cliché', cle: 'photo', largeur: 28 },
  ], "Le tableau ci-dessous synthétise les constats relevés lors de l'investigation.");

  if (r.deroulementVisite) {
    doc.setFontSize(10); doc.setFont(undefined, 'normal');
    cy = texteJustifie(r.deroulementVisite, marge, cy, A4_L - marge * 2, INTERLIGNE) + 10;
  }

  if ((r.autresPoints || []).length) {
    titre('AUTRES POINTS');
    cy += 16;
    tableau(r.autresPoints, [
      { titre: 'Chapitre', cle: 'chapitre', largeur: 28 },
      { titre: 'Élément observé', cle: 'element', largeur: 23 },
      { titre: 'Moyen de\ncontrôle', cle: 'moyen', largeur: 21 },
      { titre: 'Avis', cle: 'avis', largeur: 21 },
      { titre: 'Commentaire', cle: 'commentaire', largeur: 50 },
      { titre: 'Photo', cle: 'photo', largeur: 27 },
    ], "La section suivante présente les autres points relevés durant l'intervention.");
  }

  section('CONCLUSION', r.conclusion || '—');

  // Pied de page et numérotation des pages de contenu (la page de garde n'est pas comptée)
  const total = doc.getNumberOfPages();
  for (let i = 2; i <= total; i++) {
    doc.setPage(i);
    const py = doc.internal.pageSize.getHeight() - 20;
    doc.setDrawColor(...couleur); doc.setLineWidth(0.5);
    doc.line(marge, py, A4_L - marge, py);
    doc.setFontSize(8); doc.setTextColor(120, 120, 120);
    if (piedPage) doc.text(decouper(piedPage, 70), A4_L / 2, py + 8, { align: 'center' });
    doc.text(`${i - 1} / ${total - 1}`, A4_L - marge, py + 8, { align: 'right' });
  }

  const base = String(r.proprietaire || r.noRapport || 'rapport').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40);
  doc.save(`Rapport_${base}_${r.noRapport || ''}.pdf`.replace(/_\.pdf$/, '.pdf'));
}
