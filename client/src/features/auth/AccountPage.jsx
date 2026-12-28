import { Link } from 'react-router-dom';
import { useAuth } from './AuthProvider.jsx';

export default function AccountPage() {
  const { user } = useAuth();

  return (
    <section>
      <h1 className="text-2xl font-bold">My account</h1>
      <dl className="mt-4 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
        <dt className="font-medium">Name</dt>
        <dd>{user.fullName}</dd>
        <dt className="font-medium">Email</dt>
        <dd>{user.email}</dd>
        <dt className="font-medium">Phone</dt>
        <dd>{user.phone ?? 'Not set'}</dd>
        <dt className="font-medium">Role</dt>
        <dd>{user.role}</dd>
      </dl>
      <p className="mt-6">
        <Link to="/account/addresses" className="text-emerald-800 underline">Manage my addresses</Link>
      </p>
    </section>
  );
}
