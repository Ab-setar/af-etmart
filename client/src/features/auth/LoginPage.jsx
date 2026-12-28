import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import FormField from '../../components/FormField.jsx';
import { fieldErrors } from '../../lib/errors.js';
import { useAuth } from './AuthProvider.jsx';

export default function LoginPage() {
  const { login, status } = useAuth();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const mutation = useMutation({ mutationFn: login });
  const errors = fieldErrors(mutation.error);
  const destination = location.state?.from ?? '/account';

  if (status === 'authenticated') return <Navigate to={destination} replace />;

  const change = (event) => setForm({ ...form, [event.target.name]: event.target.value });
  const submit = (event) => {
    event.preventDefault();
    mutation.mutate({ email: form.email.trim(), password: form.password });
  };

  return (
    <section className="mx-auto max-w-md">
      <h1 className="text-2xl font-bold">Log in</h1>
      <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
        <FormField label="Email" name="email" type="email" autoComplete="email" required
          value={form.email} onChange={change} error={errors.email} />
        <FormField label="Password" name="password" type="password" autoComplete="current-password"
          required value={form.password} onChange={change} error={errors.password} />
        {mutation.isError && Object.keys(errors).length === 0 && (
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-red-900">
            {mutation.error.message}
          </p>
        )}
        <button type="submit" disabled={mutation.isPending}
          className="w-full rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
          {mutation.isPending ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <p className="mt-4 text-sm">
        New here? <Link to="/register" className="text-emerald-800 underline">Create an account</Link>
      </p>
    </section>
  );
}
