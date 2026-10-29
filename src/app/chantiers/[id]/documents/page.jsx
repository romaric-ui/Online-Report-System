'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import {
  FolderOpen, Upload, FileText, Image as ImageIcon, FileSpreadsheet, File, Download, Trash2, X,
} from 'lucide-react';
import Modal from '../../../components/Modal';
import { Alerte, Champ, Chargement, EnTetePage, EtatVide, useDroits } from '../../../components/app/AppKit';

const CATEGORIES = [
  { value: 'plan',         label: 'Plan' },
  { value: 'contrat',      label: 'Contrat' },
  { value: 'devis',        label: 'Devis' },
  { value: 'facture',      label: 'Facture' },
  { value: 'permis',       label: 'Permis de construire' },
  { value: 'pv_reception', label: 'PV de réception' },
  { value: 'rapport',      label: 'Rapport' },
  { value: 'autre',        label: 'Autre' },
];
const CAT_MAP = Object.fromEntries(CATEGORIES.map(c => [c.value, c]));

function formatSize(bytes) {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
}

function IconeFichier({ typeMime, nom }) {
  const ext = nom?.split('.').pop()?.toLowerCase();
  let Icone = File;
  if (typeMime?.startsWith('image/') || ['jpg', 'jpeg', 'png'].includes(ext)) Icone = ImageIcon;
  else if (['xls', 'xlsx'].includes(ext) || typeMime?.includes('spreadsheet') || typeMime?.includes('excel')) Icone = FileSpreadsheet;
  else if (['doc', 'docx', 'pdf'].includes(ext) || typeMime?.includes('word') || typeMime === 'application/pdf') Icone = FileText;
  return (
    <div aria-hidden="true" className="relative w-11 h-11 rounded-lg bg-app-subtle border border-app-border flex items-center justify-center text-app-faint shrink-0">
      <Icone className="w-5 h-5" />
      {ext && <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded bg-app-surface border border-app-border px-1 font-data text-[12px] leading-4 uppercase text-app-muted">{ext}</span>}
    </div>
  );
}

const chip = (actif) => `h-10 px-4 rounded-full border text-[15px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent ${
  actif ? 'bg-app-text text-app-surface border-app-text' : 'bg-app-surface text-app-muted border-app-border hover:text-app-text'
}`;

export default function DocumentsPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  const gerer = useDroits()('gererChantier');

  const [documents, setDocuments]    = useState([]);
  const [comptes, setComptes]        = useState([]);
  const [loading, setLoading]        = useState(true);
  const [error, setError]            = useState('');
  const [filtreCategorie, setFiltre] = useState('');

  const [showUpload, setShowUpload]   = useState(false);
  const [fichier, setFichier]         = useState(null);
  const [categorie, setCategorie]     = useState('');
  const [description, setDescription] = useState('');
  const [uploading, setUploading]     = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [dragOver, setDragOver]       = useState(false);
  const fileInputRef = useRef(null);

  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchDocuments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs  = filtreCategorie ? `?categorie=${encodeURIComponent(filtreCategorie)}` : '';
      const res = await fetch(`/api/chantiers/${id}/documents${qs}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur de chargement');
      setDocuments(json.data.documents || []);
      setComptes(json.data.comptes || []);
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setLoading(false);
    }
  }, [id, filtreCategorie]);

  useEffect(() => { fetchDocuments(); }, [fetchDocuments]);

  const viderFichier = () => { setFichier(null); if (fileInputRef.current) fileInputRef.current.value = ''; };

  const ouvrirUpload = () => {
    viderFichier();
    setCategorie(filtreCategorie || '');
    setDescription('');
    setUploadError('');
    setShowUpload(true);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) setFichier(f);
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!fichier) { setUploadError('Sélectionnez un fichier.'); return; }
    if (!categorie) { setUploadError('Choisissez une catégorie.'); return; }
    setUploading(true);
    setUploadError('');
    try {
      const fd = new FormData();
      fd.append('file', fichier);
      fd.append('categorie', categorie);
      if (description) fd.append('description', description);
      const res  = await fetch(`/api/chantiers/${id}/documents`, { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur pendant l’envoi');
      setShowUpload(false);
      fetchDocuments();
    } catch (err) {
      setUploadError(err.message || 'Erreur inattendue');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res  = await fetch(`/api/chantiers/${id}/documents?id_document=${confirmDelete.id_document}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur pendant la suppression');
      setConfirmDelete(null);
      fetchDocuments();
    } catch (err) {
      setConfirmDelete(null);
      setError(err.message || 'Erreur pendant la suppression');
    } finally {
      setDeleting(false);
    }
  };

  const totalDocs = comptes.reduce((s, c) => s + parseInt(c.total, 10), 0);

  return (
    <>
      <EnTetePage
        titre="Documents"
        description={`${totalDocs} document${totalDocs > 1 ? 's' : ''}, classés par catégorie`}
        actions={gerer && <button type="button" onClick={ouvrirUpload} className="btn btn-primary"><Upload className="w-4 h-4" aria-hidden="true" /> Ajouter un document</button>}
      />

      {error && <div className="mb-5"><Alerte>{error}</Alerte></div>}

      {totalDocs > 0 && (
        <div role="group" aria-label="Filtrer par catégorie" className="flex flex-wrap gap-2 mb-5">
          <button type="button" onClick={() => setFiltre('')} aria-pressed={filtreCategorie === ''} className={chip(filtreCategorie === '')}>
            Tous <span className="font-data text-[13px] opacity-70">{totalDocs}</span>
          </button>
          {CATEGORIES.map(cat => {
            const nb = comptes.find(c => c.categorie === cat.value);
            if (!nb) return null;
            const actif = filtreCategorie === cat.value;
            return (
              <button key={cat.value} type="button" onClick={() => setFiltre(actif ? '' : cat.value)} aria-pressed={actif} className={chip(actif)}>
                {cat.label} <span className="font-data text-[13px] opacity-70">{nb.total}</span>
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <Chargement texte="Chargement des documents…" />
      ) : documents.length === 0 ? (
        <EtatVide icone={FolderOpen} titre={filtreCategorie ? 'Aucun document dans cette catégorie' : 'Aucun document'}
          texte="Plans, contrats, devis, PV : gardez tout au même endroit."
          action={gerer && <button type="button" onClick={ouvrirUpload} className="btn btn-primary"><Upload className="w-4 h-4" aria-hidden="true" /> Ajouter un document</button>} />
      ) : (
        <ul className="rounded-xl border border-app-border bg-app-surface divide-y divide-app-border">
          {documents.map(doc => (
            <li key={doc.id_document} className="flex items-center gap-4 px-5 py-4">
              <IconeFichier typeMime={doc.type_mime} nom={doc.nom_original} />
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold text-app-text truncate" title={doc.nom_original}>{doc.nom_original}</p>
                {doc.description && <p className="text-[15px] text-app-muted truncate">{doc.description}</p>}
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-app-faint">
                  <span className="rounded-full border border-app-border px-2 py-0.5 text-app-muted">{CAT_MAP[doc.categorie]?.label || doc.categorie}</span>
                  <span className="font-data">{formatSize(doc.taille_fichier)}</span>
                  <span>{new Date(doc.created_at).toLocaleDateString('fr-FR')}</span>
                  {doc.uploader_prenom && <span>par {doc.uploader_prenom} {doc.uploader_nom}</span>}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <a href={doc.chemin_fichier} download={doc.nom_original} aria-label={`Télécharger ${doc.nom_original}`}
                  className="w-10 h-10 flex items-center justify-center rounded-lg text-app-faint hover:bg-app-subtle hover:text-app-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent">
                  <Download className="w-4 h-4" />
                </a>
                {gerer && (
                  <button type="button" onClick={() => setConfirmDelete(doc)} aria-label={`Supprimer ${doc.nom_original}`}
                    className="w-10 h-10 flex items-center justify-center rounded-lg text-app-faint hover:bg-app-danger-soft hover:text-app-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal isOpen={gerer && showUpload} onClose={() => setShowUpload(false)} title="Ajouter un document">
        <form onSubmit={handleUpload} className="space-y-4">
          <Alerte>{uploadError}</Alerte>
          <input
            ref={fileInputRef}
            id="doc-fichier"
            type="file"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.dwg"
            className="sr-only"
            onChange={e => setFichier(e.target.files[0] || null)}
          />
          {fichier ? (
            <div className="flex items-center gap-3 rounded-lg border border-app-border bg-app-subtle px-4 py-3">
              <IconeFichier typeMime={fichier.type} nom={fichier.name} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-app-text truncate">{fichier.name}</p>
                <p className="font-data text-[13px] text-app-muted">{formatSize(fichier.size)}</p>
              </div>
              <button type="button" onClick={viderFichier} aria-label="Retirer le fichier"
                className="w-10 h-10 flex items-center justify-center rounded-lg text-app-faint hover:bg-app-hover hover:text-app-text">
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <label
              htmlFor="doc-fichier"
              onDrop={handleDrop}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              className={`block rounded-lg border-2 border-dashed px-6 py-8 text-center cursor-pointer transition-colors ${
                dragOver ? 'border-app-accent bg-app-accent-soft' : 'border-app-border-strong bg-app-subtle hover:border-app-accent'
              }`}
            >
              <Upload className="w-8 h-8 text-app-faint mx-auto mb-2" aria-hidden="true" />
              <span className="block text-[15px] text-app-muted">
                Glissez un fichier ici ou <span className="font-semibold text-app-accent-text">choisissez-le</span>
              </span>
              <span className="mt-1 block text-[13px] text-app-faint">PDF, Word, Excel, image ou DWG, 10 Mo maximum</span>
            </label>
          )}

          <Champ label="Catégorie *" htmlFor="doc-cat">
            <select id="doc-cat" value={categorie} onChange={e => setCategorie(e.target.value)} required className="select-neu">
              <option value="">Choisir une catégorie</option>
              {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </Champ>
          <Champ label="Description" htmlFor="doc-desc">
            <input id="doc-desc" type="text" value={description} onChange={e => setDescription(e.target.value)} placeholder="Facultatif" className="input-neu" />
          </Champ>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowUpload(false)} className="btn btn-soft">Annuler</button>
            <button type="submit" disabled={uploading || !fichier || !categorie} className="btn btn-primary">
              {uploading ? 'Envoi…' : 'Ajouter le document'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={!!confirmDelete} onClose={() => setConfirmDelete(null)} title="Supprimer le document" size="sm">
        <p className="text-[15px] text-app-text">
          <strong className="font-semibold break-all">{confirmDelete?.nom_original}</strong> sera supprimé définitivement.
        </p>
        <div className="flex justify-end gap-3 mt-6">
          <button type="button" onClick={() => setConfirmDelete(null)} className="btn btn-soft">Annuler</button>
          <button type="button" onClick={handleDelete} disabled={deleting} className="btn btn-danger">{deleting ? 'Suppression…' : 'Supprimer'}</button>
        </div>
      </Modal>
    </>
  );
}
