import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { parseError } from '../api/client';
import Field, { Alert } from '../components/Field';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setFieldErrors({});
    const fe = {};
    if (!/^\S+@\S+\.\S+$/.test(form.email)) fe.email = 'Enter a valid email';
    if (!form.password) fe.password = 'Password is required';
    if (Object.keys(fe).length) return setFieldErrors(fe);

    setBusy(true);
    try {
      await login(form.email.trim(), form.password);
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch (err) {
      const p = parseError(err);
      setError(p.message); setFieldErrors(p.fieldErrors);
    } finally { setBusy(false); }
  };

  return (
    <main className="card narrow">
      <h1>Log in</h1>
      <Alert>{error}</Alert>
      <form onSubmit={submit} noValidate>
        <Field label="Email" name="email" type="email" autoComplete="email" value={form.email} onChange={set} error={fieldErrors.email} />
        <Field label="Password" name="password" type="password" autoComplete="current-password" value={form.password} onChange={set} error={fieldErrors.password} />
        <button className="primary" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
      <p className="muted">No account? <Link to="/register">Register</Link></p>
    </main>
  );
}
