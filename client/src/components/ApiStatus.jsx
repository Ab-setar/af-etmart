import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api.js';

export default function ApiStatus() {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => api('/health', { signal }),
  });

  if (isPending) return <p role="status">Checking the server…</p>;

  if (isError) {
    return (
      <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-900">
        <p>{error.message}</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-2 rounded bg-red-700 px-3 py-1 text-white focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-emerald-900">
      Server: {data.status}. Database: {data.database}.
    </p>
  );
}
