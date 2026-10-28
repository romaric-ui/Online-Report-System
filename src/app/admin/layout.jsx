import AdminLayout from '../components/admin/AdminLayout';

export const metadata = { title: 'Administration · PROJECTRA' };

export default function Layout({ children }) {
  return <AdminLayout>{children}</AdminLayout>;
}
