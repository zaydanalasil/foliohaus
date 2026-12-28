import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../lib/api';

type FieldErrors = Partial<Record<string, string>>;

function firstIssues(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

// Client-side mirrors of the server Zod schemas, for instant field feedback.
const loginSchema = z.object({
  email: z.email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
});
const registerSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your full name (at least 2 characters).'),
  email: z.email('Enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
});

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setFieldErrors(firstIssues(parsed.error));
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const user = await login(parsed.data.email, parsed.data.password);
      const from = params.get('from');
      navigate(from ?? (user.role === 'admin' ? '/admin' : '/account'), { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Sign in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="container section narrow">
      <div className="card auth-card">
        <h1>Welcome back</h1>
        <p className="muted">Sign in to track orders, manage your wishlist, and check out faster.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <form onSubmit={submit} noValidate>
          <label className="field">
            <span>Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" aria-invalid={Boolean(fieldErrors.email)} />
          </label>
          {fieldErrors.email && <p className="field-error" role="alert">{fieldErrors.email}</p>}
          <label className="field">
            <span>Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" aria-invalid={Boolean(fieldErrors.password)} />
          </label>
          {fieldErrors.password && <p className="field-error" role="alert">{fieldErrors.password}</p>}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <p className="muted small">
          New to FolioHaus? <Link to="/register">Create an account</Link>
        </p>
        <div className="demo-box">
          <h2>Demo accounts (local dev)</h2>
          <p className="mono small">Reader: reader@foliohaus.demo / Reader123!</p>
          <p className="mono small">Admin: admin@foliohaus.demo / Admin123!</p>
        </div>
      </div>
    </main>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const parsed = registerSchema.safeParse({ name, email, password });
    if (!parsed.success) {
      setFieldErrors(firstIssues(parsed.error));
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      await register(parsed.data.name, parsed.data.email, parsed.data.password);
      navigate('/account', { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Registration failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="container section narrow">
      <div className="card auth-card">
        <h1>Create your account</h1>
        <p className="muted">One account for orders, wishlists, and reviews. No tracking pixels were harmed.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <form onSubmit={submit} noValidate>
          <label className="field">
            <span>Full name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" aria-invalid={Boolean(fieldErrors.name)} />
          </label>
          {fieldErrors.name && <p className="field-error" role="alert">{fieldErrors.name}</p>}
          <label className="field">
            <span>Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" aria-invalid={Boolean(fieldErrors.email)} />
          </label>
          {fieldErrors.email && <p className="field-error" role="alert">{fieldErrors.email}</p>}
          <label className="field">
            <span>Password (8+ characters)</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" aria-invalid={Boolean(fieldErrors.password)} />
          </label>
          {fieldErrors.password && <p className="field-error" role="alert">{fieldErrors.password}</p>}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
        </form>
        <p className="muted small">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
