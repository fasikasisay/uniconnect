import { useState } from 'react';
import api, { parseError, TOKEN_KEY } from '../api/client';
import { validatePassword } from './Register';
import Field, { Alert } from '../components/Field';

const empty = { currentPassword: '', newPassword: '', confirmPassword: '' };

export default function AccountSettings() {
  const [form, setForm] = useState(empty);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setMsg({ type: '', text: '' });
    const fe = {};
    if (!form.currentPassword) fe.currentPassword = 'Current password is required';
    const pwErr = validatePassword(form.newPassword);
    if (pwErr) fe.newPassword = pwErr;
    if (form.newPassword !== form.confirmPassword) fe.confirmPassword = 'Passwords do not match';
    setFieldErrors(fe);
    if (Object.keys(fe).length) return;

    setBusy(true);
    try {
      const res = await api.put('/users/change-password', form);
      // The server invalidated the old token; keep this session alive with the new one.
      localStorage.setItem(TOKEN_KEY, res.data.data.token);
      setForm(empty);
      setMsg({ type: 'success', text: 'Password changed. Other sessions were signed out.' });
    } catch (err) {
      const p = parseError(err);
      setMsg({ type: 'error', text: p.message }); setFieldErrors(p.fieldErrors);
    } finally { setBusy(false); }
  };

  return (
    <main className="card narrow">
      <h1>Account settings</h1>
      <h2>Change password</h2>
      <Alert type={msg.type || 'error'}>{msg.text}</Alert>
      <form onSubmit={submit} noValidate>
        <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" value={form.currentPassword} onChange={set} error={fieldErrors.currentPassword} />
        <Field label="New password" name="newPassword" type="password" autoComplete="new-password" value={form.newPassword} onChange={set} error={fieldErrors.newPassword} hint="8+ characters with upper, lower case and a digit" />
        <Field label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" value={form.confirmPassword} onChange={set} error={fieldErrors.confirmPassword} />
        <button className="primary" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
      </form>
    </main>
  );
}
