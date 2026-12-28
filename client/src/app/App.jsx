import { Link, Route, Routes } from 'react-router-dom';
import ApiStatus from '../components/ApiStatus.jsx';
import AccountPage from '../features/auth/AccountPage.jsx';
import LoginPage from '../features/auth/LoginPage.jsx';
import RegisterPage from '../features/auth/RegisterPage.jsx';
import RequireAuth from '../features/auth/RequireAuth.jsx';
import Layout from './Layout.jsx';

function Home() {
  return (
    <section>
      <h1 className="text-3xl font-bold">AF-EtMart</h1>
      <p className="mt-2 text-slate-600">Ethiopia's multi-vendor marketplace.</p>
      <div className="mt-6">
        <ApiStatus />
      </div>
    </section>
  );
}

function NotFound() {
  return (
    <section>
      <h1 className="text-2xl font-bold">Page not found</h1>
      <Link to="/" className="mt-4 inline-block text-emerald-800 underline">
        Back to the home page
      </Link>
    </section>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route element={<RequireAuth />}>
          <Route path="/account" element={<AccountPage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
