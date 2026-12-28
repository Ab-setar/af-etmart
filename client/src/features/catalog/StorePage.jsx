import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatEtb } from '../../lib/format.js';
import ProductsPage from './ProductsPage.jsx';

export default function StorePage() {
  const { slug } = useParams();
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['store', slug],
    queryFn: ({ signal }) => api(`/stores/${encodeURIComponent(slug)}`, { signal }),
  });

  if (isPending) return <p role="status">Loading…</p>;
  if (isError) {
    return (
      <div role="alert">
        <p>{error.status === 404 || error.status === 422 ? 'This store was not found.' : error.message}</p>
        {error.status >= 500 || error.status === 0 ? (
          <button type="button" onClick={() => refetch()} className="mt-2 rounded border px-3 py-1">Try again</button>
        ) : (
          <Link to="/" className="text-emerald-800 underline">Back to all products</Link>
        )}
      </div>
    );
  }

  const { store } = data;
  return (
    <>
      <header className="mb-8">
        <h1 className="text-2xl font-bold">{store.storeName}</h1>
        {store.description && <p className="mt-2 whitespace-pre-line">{store.description}</p>}
        <dl className="mt-4 space-y-1 text-sm">
          <div className="flex gap-2"><dt className="font-medium">Address</dt><dd>{store.physicalAddress}</dd></div>
          <div className="flex gap-2"><dt className="font-medium">Phone</dt><dd>{store.publicPhone}</dd></div>
          {store.publicEmail && <div className="flex gap-2"><dt className="font-medium">Email</dt><dd>{store.publicEmail}</dd></div>}
          <div className="flex gap-2"><dt className="font-medium">Delivery fee</dt><dd>{formatEtb(store.deliveryFeeSantim)}</dd></div>
          {store.deliveryNote && <div className="flex gap-2"><dt className="font-medium">Delivery note</dt><dd>{store.deliveryNote}</dd></div>}
        </dl>
      </header>
      <ProductsPage storeSlug={slug} />
    </>
  );
}
