/**
 * Jour au format AAAA-MM-JJ, dans le fuseau local (navigateur ou serveur).
 * mysql2 renvoie une colonne DATE comme un Date à minuit heure locale : toISOString()
 * le décalerait à la veille dès que le fuseau est en avance sur UTC (Afrique de l'Ouest, Europe).
 */
export function jourLocal(d = new Date()) {
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const x = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(x.getTime())) return '';
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

/** Jour décalé de n jours (n négatif pour reculer), au format AAAA-MM-JJ. */
export function jourDecale(n, depuis = new Date()) {
  const d = typeof depuis === 'string' ? new Date(`${jourLocal(depuis)}T12:00:00`) : new Date(depuis);
  d.setDate(d.getDate() + n);
  return jourLocal(d);
}

/** Vrai pour un jour AAAA-MM-JJ qui existe (« 2026-02-30 » deviendrait le 2 mars : refusé). */
export function estJourValide(jour) {
  return typeof jour === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(jour)
    && jourLocal(new Date(`${jour}T12:00:00`)) === jour;
}
