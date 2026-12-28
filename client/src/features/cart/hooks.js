import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { useAuth } from '../auth/AuthProvider.jsx';

// The server calculates every price and total. The browser only displays them.
export function useCart() {
  const { status } = useAuth();
  return useQuery({
    queryKey: ['cart'],
    queryFn: ({ signal }) => api('/cart', { auth: true, signal }),
    enabled: status === 'authenticated',
  });
}

// Every cart change answers with the new cart, which replaces the cached one.
export function useCartMutation(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: (data) => queryClient.setQueryData(['cart'], data) });
}

export const countItems = (cart) =>
  cart?.sellers.reduce((sum, seller) => sum + seller.items.reduce((n, item) => n + item.quantity, 0), 0) ?? 0;
