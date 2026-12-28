import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { birrToSantim } from '../../lib/format.js';
import ProductCard from './ProductCard.jsx';

const LIMIT = 12;
const SORTS = { newest: 'Newest', price_asc: 'Price: low to high', price_desc: 'Price: high to low' };
const input = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700';

function Filters({ params, categories, onApply }) {
  const submit = (event) => {
    event.preventDefault();
    onApply(Object.fromEntries(new FormData(event.currentTarget)));
  };
  const birr = (santim) => (santim ? String(Number(santim) / 100) : '');

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Filter products">
      <div className="lg:col-span-2">
        <label htmlFor="f-q" className="block text-sm font-medium">Search</label>
        <input id="f-q" name="q" type="search" minLength={2} maxLength={100} defaultValue={params.q} className={input} />
      </div>
      <div>
        <label htmlFor="f-category" className="block text-sm font-medium">Category</label>
        <select id="f-category" name="categoryId" defaultValue={params.categoryId} className={input}>
          <option value="">All categories</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>{category.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="f-sort" className="block text-sm font-medium">Sort by</label>
        <select id="f-sort" name="sort" defaultValue={params.sort} className={input}>
          {Object.entries(SORTS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="f-min" className="block text-sm font-medium">Min price (ETB)</label>
        <input id="f-min" name="minPrice" type="number" min="0" step="any" inputMode="decimal" defaultValue={birr(params.minPrice)} className={input} />
      </div>
      <div>
        <label htmlFor="f-max" className="block text-sm font-medium">Max price (ETB)</label>
        <input id="f-max" name="maxPrice" type="number" min="0" step="any" inputMode="decimal" defaultValue={birr(params.maxPrice)} className={input} />
      </div>
      <div className="flex items-end">
        <button type="submit" className="w-full rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
          Apply
        </button>
      </div>
    </form>
  );
}

// Filters and the page number live in the address bar, so links can be shared.
export default function ProductsPage({ storeSlug }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Math.max(1, Math.floor(Number(searchParams.get('page'))) || 1);
  const sortParam = searchParams.get('sort');
  const params = {
    q: searchParams.get('q') ?? '',
    categoryId: searchParams.get('categoryId') ?? '',
    minPrice: searchParams.get('minPrice') ?? '',
    maxPrice: searchParams.get('maxPrice') ?? '',
    sort: sortParam in SORTS ? sortParam : 'newest',
  };

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => api('/categories', { signal }),
    staleTime: 5 * 60_000,
  });
  const categories = categoriesQuery.data?.categories ?? [];

  const query = useQuery({
    queryKey: ['products', storeSlug ?? null, params, page],
    queryFn: ({ signal }) => {
      const qs = new URLSearchParams({ sort: params.sort, page: String(page), limit: String(LIMIT) });
      for (const key of ['q', 'categoryId', 'minPrice', 'maxPrice']) if (params[key]) qs.set(key, params[key]);
      if (storeSlug) qs.set('storeSlug', storeSlug);
      return api(`/products?${qs}`, { signal, meta: true });
    },
    placeholderData: keepPreviousData,
  });

  const apply = (form) => {
    const next = new URLSearchParams();
    const q = String(form.q ?? '').trim();
    if (q.length >= 2) next.set('q', q);
    if (form.categoryId) next.set('categoryId', String(form.categoryId));
    for (const key of ['minPrice', 'maxPrice']) {
      const santim = birrToSantim(form[key]);
      if (santim !== null) next.set(key, String(santim));
    }
    if (form.sort && form.sort !== 'newest') next.set('sort', String(form.sort));
    setSearchParams(next);
  };

  const goToPage = (target) => {
    const next = new URLSearchParams(searchParams);
    next.set('page', String(target));
    setSearchParams(next);
    window.scrollTo(0, 0);
  };

  const Heading = storeSlug ? 'h2' : 'h1';
  const products = query.data?.products ?? [];

  return (
    <section>
      <Heading className="text-2xl font-bold">{storeSlug ? 'Products from this store' : 'All products'}</Heading>
      <div className="mt-4">
        <Filters key={searchParams.toString()} params={params} categories={categories} onApply={apply} />
      </div>

      <div className="mt-6" aria-busy={query.isPlaceholderData}>
        {query.isPending && <p role="status">Loading products…</p>}
        {query.isError && (
          <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-900">
            <p>{query.error.message}</p>
            <button type="button" onClick={() => query.refetch()} className="mt-2 rounded bg-red-700 px-3 py-1 text-white">Try again</button>
          </div>
        )}
        {query.isSuccess && products.length === 0 && (
          <p>{page > 1 ? 'No more products.' : 'No products match your search.'}</p>
        )}
        {products.length > 0 && (
          <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </ul>
        )}
      </div>

      {query.isSuccess && (page > 1 || query.data.meta?.hasMore) && (
        <nav aria-label="Pages" className="mt-6 flex items-center justify-between">
          <button type="button" disabled={page <= 1} onClick={() => goToPage(page - 1)} className="rounded border border-slate-300 px-4 py-2 disabled:opacity-50">
            Previous
          </button>
          <span>Page {page}</span>
          <button type="button" disabled={!query.data.meta?.hasMore} onClick={() => goToPage(page + 1)} className="rounded border border-slate-300 px-4 py-2 disabled:opacity-50">
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
