import { redirect } from 'next/navigation';

// L’ajout d’un ouvrier se fait dans un modal : l'ancienne adresse ouvre la liste avec ce modal.
export default function Page() {
  redirect('/equipes?ajout=1');
}
