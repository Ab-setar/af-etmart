import { Link, Route, Routes } from 'react-router-dom';
import ApiStatus from '../components/ApiStatus.jsx';

function Home() {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-3xl font-bold">AF-EtMart</h1>
      <p className="mt-2 text-slate-600">Ethiopia's multi-vendor marketplace.</p>
      <div className="mt-6">
        <ApiStatus />
      </div>
    </main>
  );
}

function NotFound() {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <Link to="/" className="mt-4 inline-block text-emerald-700 underline">
        Back to the home page
      </Link>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
