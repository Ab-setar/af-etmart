import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { formatEtb } from '../../lib/format.js';
import AddToCart from '../cart/AddToCart.jsx';

export default function ProductPage() {
  const { id } = useParams();
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['product', id],
    queryFn: ({ signal }) => api(`/products/${encodeURIComponent(id)}`, { signal }),
  });

  if (isPending) return <p role="status">Loading…</p>;
  if (isError) {
    return (
      <div role="alert">
        <p>{error.status === 404 || error.status === 422 ? 'This product was not found.' : error.message}</p>
        {error.status >= 500 || error.status === 0 ? (
          <button type="button" onClick={() => refetch()} className="mt-2 rounded border px-3 py-1">Try again</button>
        ) : (
          <Link to="/" className="text-emerald-800 underline">Back to all products</Link>
        )}
      </div>
    );
  }

  const { product } = data;
  return (
    <article className="grid gap-6 md:grid-cols-2">
      <div aria-hidden="true" className="flex aspect-square items-center justify-center rounded-lg bg-slate-100 text-8xl font-bold text-slate-400">
        {product.name.charAt(0).toUpperCase()}
      </div>
      <div>
        <p className="text-sm text-slate-600">{product.category.name}</p>
        <h1 className="text-2xl font-bold">{product.name}</h1>
        <p className="mt-2 text-2xl font-semibold">{formatEtb(product.priceSantim)}</p>
        <p className={`mt-1 font-medium ${product.inStock ? 'text-emerald-800' : 'text-red-700'}`}>
          {product.inStock ? `In stock (${product.stockQuantity} available)` : 'Out of stock'}
        </p>
        <p className="mt-4 whitespace-pre-line">{product.description}</p>
        <AddToCart product={product} />
        <dl className="mt-6 space-y-1 text-sm">
          <div className="flex gap-2">
            <dt className="font-medium">Sold by</dt>
            <dd><Link to={`/stores/${product.store.slug}`} className="text-emerald-800 underline">{product.store.storeName}</Link></dd>
          </div>
          <div className="flex gap-2">
            <dt className="font-medium">Delivery fee</dt>
            <dd>{formatEtb(product.store.deliveryFeeSantim)} (Addis Ababa only, pay on delivery)</dd>
          </div>
        </dl>
      </div>
    </article>
  );
}
