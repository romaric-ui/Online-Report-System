import { redirect } from 'next/navigation';

// L’ajout de matériel se fait dans un modal : l'ancienne adresse ouvre la liste avec ce modal.
export default function Page() {
  redirect('/materiel?ajout=1');
}
