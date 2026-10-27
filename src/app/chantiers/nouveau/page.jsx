import { redirect } from 'next/navigation';

// La création du chantier se fait dans un modal : l'ancienne adresse ouvre la liste avec ce modal.
export default function Page() {
  redirect('/chantiers?nouveau=1');
}
