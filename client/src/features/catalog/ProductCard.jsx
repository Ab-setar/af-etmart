import { Link } from 'react-router-dom';
import { formatEtb } from '../../lib/format.js';

export default function ProductCard({ product }) {
  return (
    <li className="rounded-lg border border-slate-200 p-3">
      <Link to={`/products/${product.id}`} className="block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
        <div aria-hidden="true" className="flex aspect-square items-center justify-center rounded bg-slate-100 text-4xl font-bold text-slate-400">
          {product.name.charAt(0).toUpperCase()}
        </div>
        <span className="mt-2 block font-medium">{product.name}</span>
      </Link>
      <p className="mt-1 font-semibold">{formatEtb(product.priceSantim)}</p>
      <p className="text-sm text-slate-600">{product.store.storeName}</p>
      {!product.inStock && <p className="mt-1 text-sm font-medium text-red-700">Out of stock</p>}
    </li>
  );
}
