import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import FormField from '../../components/FormField.jsx';
import { fieldErrors } from '../../lib/errors.js';
import { useAuth } from './AuthProvider.jsx';

export default function RegisterPage() {
  const { register, status } = useAuth();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' });
  const mutation = useMutation({ mutationFn: register });
  const errors = fieldErrors(mutation.error);

  if (status === 'authenticated') return <Navigate to="/account" replace />;

  const change = (event) => setForm({ ...form, [event.target.name]: event.target.value });
  const submit = (event) => {
    event.preventDefault();
    const phone = form.phone.trim();
    mutation.mutate({
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      password: form.password,
      ...(phone ? { phone } : {}),
    });
  };

  return (
    <section className="mx-auto max-w-md">
      <h1 className="text-2xl font-bold">Create an account</h1>
      <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
        <FormField label="Full name" name="fullName" autoComplete="name" required
          value={form.fullName} onChange={change} error={errors.fullName} />
        <FormField label="Email" name="email" type="email" autoComplete="email" required
          value={form.email} onChange={change} error={errors.email} />
        <FormField label="Phone (optional)" name="phone" type="tel" autoComplete="tel"
          hint="Format: +251900000000" value={form.phone} onChange={change} error={errors.phone} />
        <FormField label="Password" name="password" type="password" autoComplete="new-password"
          required hint="At least 10 characters" value={form.password} onChange={change}
          error={errors.password} />
        {mutation.isError && Object.keys(errors).length === 0 && (
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-red-900">
            {mutation.error.message}
          </p>
        )}
        <button type="submit" disabled={mutation.isPending}
          className="w-full rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
          {mutation.isPending ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p className="mt-4 text-sm">
        Already registered? <Link to="/login" className="text-emerald-800 underline">Log in</Link>
      </p>
    </section>
  );
}
