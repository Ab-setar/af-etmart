import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import FormField from '../../components/FormField.jsx';
import { api } from '../../lib/api.js';
import { fieldErrors } from '../../lib/errors.js';

const EMPTY = { recipientName: '', phone: '', city: 'Addis Ababa', subcity: '', woreda: '', houseNumber: '', landmark: '' };

function AddressForm({ onSaved }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [isDefault, setIsDefault] = useState(false);
  const mutation = useMutation({
    mutationFn: (body) => api('/addresses', { method: 'POST', auth: true, body }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['addresses'] });
      setForm(EMPTY);
      setIsDefault(false);
      onSaved();
    },
  });
  const errors = fieldErrors(mutation.error);
  const change = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  const submit = (event) => {
    event.preventDefault();
    const body = { recipientName: form.recipientName.trim(), phone: form.phone.trim(), city: form.city.trim(), landmark: form.landmark.trim() };
    for (const key of ['subcity', 'woreda', 'houseNumber']) if (form[key].trim()) body[key] = form[key].trim();
    if (isDefault) body.isDefault = true;
    mutation.mutate(body);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-lg border border-slate-200 p-4">
      <h2 className="font-semibold">Add an address</h2>
      <FormField label="Recipient name" name="recipientName" required value={form.recipientName} onChange={change} error={errors.recipientName} />
      <FormField label="Phone" name="phone" type="tel" required hint="Format: +251900000000" value={form.phone} onChange={change} error={errors.phone} />
      <FormField label="City" name="city" required hint="We currently deliver only in Addis Ababa" value={form.city} onChange={change} error={errors.city} />
      <FormField label="Subcity (optional)" name="subcity" value={form.subcity} onChange={change} error={errors.subcity} />
      <FormField label="Woreda (optional)" name="woreda" value={form.woreda} onChange={change} error={errors.woreda} />
      <FormField label="House number (optional)" name="houseNumber" value={form.houseNumber} onChange={change} error={errors.houseNumber} />
      <FormField label="Landmark" name="landmark" required hint="Something near the house that helps the courier find it" value={form.landmark} onChange={change} error={errors.landmark} />
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={isDefault} onChange={(event) => setIsDefault(event.target.checked)} />
        Make this my default address
      </label>
      {mutation.isError && Object.keys(errors).length === 0 && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-red-900">{mutation.error.message}</p>
      )}
      <button type="submit" disabled={mutation.isPending} className="rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white disabled:opacity-60">
        {mutation.isPending ? 'Saving…' : 'Save address'}
      </button>
    </form>
  );
}

export default function AddressesPage() {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['addresses'],
    queryFn: ({ signal }) => api('/addresses', { auth: true, signal }),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['addresses'] });
  const makeDefault = useMutation({
    mutationFn: (id) => api(`/addresses/${id}`, { method: 'PATCH', auth: true, body: { isDefault: true } }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id) => api(`/addresses/${id}`, { method: 'DELETE', auth: true }),
    onSuccess: refresh,
  });

  if (isPending) return <p role="status">Loading your addresses…</p>;
  if (isError) {
    return (
      <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-900">
        <p>{error.message}</p>
        <button type="button" onClick={() => refetch()} className="mt-2 rounded bg-red-700 px-3 py-1 text-white">Try again</button>
      </div>
    );
  }

  const addresses = data.addresses;
  const actionError = makeDefault.error ?? remove.error;
  return (
    <section>
      <h1 className="text-2xl font-bold">My addresses</h1>
      {actionError && <p role="alert" className="mt-2 text-red-700">{actionError.message}</p>}
      {addresses.length === 0 && <p className="mt-4">You have no saved addresses yet.</p>}
      <ul className="mt-4 space-y-3">
        {addresses.map((address) => (
          <li key={address.id} className="rounded-lg border border-slate-200 p-4">
            <p className="font-medium">
              {address.recipientName}
              {address.isDefault && <span className="ml-2 rounded bg-emerald-100 px-2 py-0.5 text-sm text-emerald-900">Default</span>}
            </p>
            <p>{[address.houseNumber, address.woreda && `Woreda ${address.woreda}`, address.subcity, address.city].filter(Boolean).join(', ')}</p>
            <p className="text-sm text-slate-600">Near {address.landmark}. Phone {address.phone}</p>
            <div className="mt-2 flex gap-2">
              {!address.isDefault && (
                <button type="button" disabled={makeDefault.isPending} onClick={() => makeDefault.mutate(address.id)} className="rounded border border-slate-300 px-3 py-1 disabled:opacity-50">Make default</button>
              )}
              <button type="button" disabled={remove.isPending}
                onClick={() => { if (window.confirm('Delete this address?')) remove.mutate(address.id); }}
                className="rounded border border-red-300 px-3 py-1 text-red-800 disabled:opacity-50">Delete</button>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-6">
        {adding || addresses.length === 0 ? (
          <AddressForm onSaved={() => setAdding(false)} />
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white">Add an address</button>
        )}
      </div>
    </section>
  );
}
