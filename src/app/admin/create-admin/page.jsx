import { redirect } from 'next/navigation';

// La création de compte se fait dans un modal de la page Utilisateurs.
export default function CreateAdminPage() {
  redirect('/admin/users?ajout=1');
}
