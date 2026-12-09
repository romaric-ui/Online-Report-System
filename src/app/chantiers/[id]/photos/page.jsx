'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { Camera, UploadCloud, Trash2, BadgeCheck, Undo2 } from 'lucide-react';
import Modal from '../../../components/Modal';
import { Alerte, Champ, Chargement, EnTetePage, EtatVide, Pastille, useDroits } from '../../../components/app/AppKit';
import { PHOTO_TYPES_ACCEPTES, erreurPhoto, estValidee, peutSupprimerPhoto } from '../../../../../lib/photos';

const PHOTO_TYPES = [
  { value: 'avant',    label: 'Avant' },
  { value: 'pendant',  label: 'Pendant' },
  { value: 'apres',    label: 'Après' },
  { value: 'probleme', label: 'Problème' },
];
const typeLabel = (v) => PHOTO_TYPES.find((t) => t.value === v)?.label || 'Autre';
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

const FORM_VIDE = { type_photo: 'pendant', legende: '', fichier: null };

export default function ChantierPhotosPage({ params: paramsPromise }) {
  const { id } = use(paramsPromise);
  const peut = useDroits();
  const gerer = peut('ajouterPhoto');
  const valider = peut('validerPhoto');
  const { data: session } = useSession();
  const [actionErreur, setActionErreur] = useState('');
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(FORM_VIDE);
  const [apercu, setApercu] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [agrandie, setAgrandie] = useState(null);

  const loadPhotos = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const p = new URLSearchParams();
      if (typeFilter) p.set('type_photo', typeFilter);
      const res = await fetch(`/api/chantiers/${id}/photos?${p.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Impossible de charger les photos');
      setPhotos(json.data || []);
    } catch (err) {
      setLoadError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [id, typeFilter]);

  useEffect(() => { loadPhotos(); }, [loadPhotos]);

  // Libère l'aperçu local quand il change
  useEffect(() => () => { if (apercu) URL.revokeObjectURL(apercu); }, [apercu]);

  const ouvrir = () => { setForm(FORM_VIDE); setApercu(null); setError(''); setShowModal(true); };

  // Taille et format vérifiés dès le choix : un fichier refusé n'est jamais envoyé
  const handleFileChange = (event) => {
    const choisi = event.target.files?.[0] || null;
    const refus = erreurPhoto(choisi);
    const fichier = refus ? null : choisi;
    if (refus) event.target.value = '';
    setError(refus);
    setForm((prev) => ({ ...prev, fichier }));
    setApercu(fichier ? URL.createObjectURL(fichier) : null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!form.fichier) { setError('Choisissez une image (JPG, PNG ou WebP).'); return; }
    setError('');
    setSaving(true);
    try {
      const data = new FormData();
      data.append('file', form.fichier);
      data.append('type_photo', form.type_photo);
      data.append('legende', form.legende);
      const res = await fetch(`/api/chantiers/${id}/photos`, { method: 'POST', body: data });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Erreur lors de l’ajout de la photo');
      setShowModal(false);
      loadPhotos();
    } catch (err) {
      setError(err.message || 'Erreur inattendue');
    } finally {
      setSaving(false);
    }
  };

  // Valider ou retirer la validation (admin), supprimer (règle de peutSupprimerPhoto, refaite par l'API)
  const agir = async (photo, methode, corps) => {
    setActionErreur('');
    try {
      const res = await fetch(`/api/chantiers/${id}/photos/${photo.id_photo}`, {
        method: methode,
        headers: corps ? { 'Content-Type': 'application/json' } : undefined,
        body: corps ? JSON.stringify(corps) : undefined,
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Action impossible');
      setAgrandie(null);
      loadPhotos();
    } catch (err) {
      setActionErreur(err.message || 'Erreur inattendue');
    }
  };

  const supprimer = (photo) => {
    const avertissement = estValidee(photo) ? ' Elle a été validée.' : '';
    if (window.confirm(`Supprimer définitivement cette photo ?${avertissement}`)) agir(photo, 'DELETE');
  };

  const actionsPhoto = (photo) => (
    <div className="flex flex-wrap gap-2">
      {valider && (estValidee(photo) ? (
        <button type="button" onClick={() => agir(photo, 'PUT', { validee: false })} className="btn btn-soft">
          <Undo2 className="w-4 h-4" aria-hidden="true" /> Retirer la validation
        </button>
      ) : (
        <button type="button" onClick={() => agir(photo, 'PUT', { validee: true })} className="btn btn-soft">
          <BadgeCheck className="w-4 h-4" aria-hidden="true" /> Valider
        </button>
      ))}
      {peutSupprimerPhoto(photo, session) && (
        <button type="button" onClick={() => supprimer(photo)} className="btn btn-soft text-app-danger">
          <Trash2 className="w-4 h-4" aria-hidden="true" /> Supprimer
        </button>
      )}
    </div>
  );

  const filtres = [{ value: '', label: 'Toutes' }, ...PHOTO_TYPES];

  return (
    <>
      <EnTetePage
        titre="Photos"
        description="Avant, pendant, après : l’histoire du chantier en images."
        actions={gerer && <button type="button" onClick={ouvrir} className="btn btn-primary"><UploadCloud className="w-4 h-4" aria-hidden="true" /> Ajouter une photo</button>}
      />

      <div role="group" aria-label="Filtrer par type" className="flex flex-wrap gap-2 mb-5">
        {filtres.map((f) => (
          <button
            key={f.value || 'toutes'}
            type="button"
            onClick={() => setTypeFilter(f.value)}
            aria-pressed={typeFilter === f.value}
            className={`h-10 px-4 rounded-full border text-[15px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-app-accent ${
              typeFilter === f.value ? 'bg-app-text text-app-surface border-app-text' : 'bg-app-surface text-app-muted border-app-border hover:text-app-text'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loadError && <div className="mb-5"><Alerte>{loadError}</Alerte></div>}
      {actionErreur && <div className="mb-5"><Alerte>{actionErreur}</Alerte></div>}

      {loading ? (
        <Chargement texte="Chargement des photos…" />
      ) : photos.length === 0 ? (
        <EtatVide icone={Camera} titre={typeFilter ? 'Aucune photo de ce type' : 'Aucune photo pour l’instant'}
          action={gerer && <button type="button" onClick={ouvrir} className="btn btn-primary"><UploadCloud className="w-4 h-4" aria-hidden="true" /> Ajouter une photo</button>} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {photos.map((photo) => (
            <li key={photo.id_photo} className="rounded-xl overflow-hidden border border-app-border bg-app-surface">
              <button type="button" onClick={() => setAgrandie(photo)} className="block w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-app-accent" aria-label={`Agrandir : ${photo.legende || typeLabel(photo.type_photo)}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- fichier privé servi par /api/fichiers */}
                <img src={photo.url} alt={photo.legende || `Photo ${typeLabel(photo.type_photo).toLowerCase()}`} loading="lazy" className="h-52 w-full object-cover bg-app-subtle" />
              </button>
              <div className="px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <span className="rounded-full border border-app-border px-2.5 py-0.5 text-[13px] font-medium text-app-muted">{typeLabel(photo.type_photo)}</span>
                    {estValidee(photo) && <Pastille ton="ok">Validée</Pastille>}
                  </span>
                  <span className="font-data text-[13px] text-app-faint">{fmtDate(photo.created_at)}</span>
                </div>
                <p className="mt-2 text-[15px] text-app-text line-clamp-2">{photo.legende || <span className="text-app-faint">Sans légende</span>}</p>
                {photo.auteur_prenom && <p className="mt-1 text-[13px] text-app-faint">Par {photo.auteur_prenom} {photo.auteur_nom}</p>}
                <div className="mt-3">{actionsPhoto(photo)}</div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal isOpen={gerer && showModal} onClose={() => setShowModal(false)} title="Ajouter une photo">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Alerte>{error}</Alerte>
          <Champ label="Image" htmlFor="p-fichier" aide="JPG (ou JPEG), PNG ou WebP, 15 Mo maximum.">
            <input id="p-fichier" type="file" accept={PHOTO_TYPES_ACCEPTES.join(',')} onChange={handleFileChange}
              className="block w-full text-[15px] text-app-muted file:mr-4 file:h-10 file:px-4 file:rounded-lg file:border file:border-app-border-strong file:bg-app-surface file:text-app-text file:font-semibold hover:file:bg-app-hover" />
          </Champ>
          {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local (blob:) */}
          {apercu && <img src={apercu} alt="Aperçu de la photo choisie" className="w-full max-h-64 object-contain rounded-lg border border-app-border bg-app-subtle" />}
          <Champ label="Type" htmlFor="p-type">
            <select id="p-type" value={form.type_photo} onChange={(e) => setForm((prev) => ({ ...prev, type_photo: e.target.value }))} className="select-neu">
              {PHOTO_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Champ>
          <Champ label="Légende" htmlFor="p-legende">
            <textarea id="p-legende" value={form.legende} onChange={(e) => setForm((prev) => ({ ...prev, legende: e.target.value }))} rows={3} className="textarea-neu" placeholder="Ex. : coffrage poteau P3" />
          </Champ>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowModal(false)} className="btn btn-soft">Annuler</button>
            <button type="submit" disabled={saving || !form.fichier} className="btn btn-primary">{saving ? 'Envoi…' : 'Ajouter la photo'}</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={!!agrandie} onClose={() => setAgrandie(null)} title={agrandie ? `${typeLabel(agrandie.type_photo)} · ${fmtDate(agrandie.created_at)}` : ''} size="xl">
        {agrandie && (
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element -- fichier privé servi par /api/fichiers */}
            <img src={agrandie.url} alt={agrandie.legende || 'Photo du chantier'} className="w-full max-h-[70vh] object-contain rounded-lg bg-app-subtle" />
            {agrandie.legende && <figcaption className="mt-3 text-[15px] text-app-text">{agrandie.legende}</figcaption>}
          </figure>
        )}
      </Modal>
    </>
  );
}
