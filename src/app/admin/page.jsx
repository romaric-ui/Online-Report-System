import { redirect } from 'next/navigation';

// Le middleware réserve /admin aux administrateurs (sans session : renvoi vers /admin-login).
// L'ancien formulaire en double est supprimé : on se connecte sur /admin-login.
export default function AdminPage() {
  redirect('/admin/dashboard');
}
