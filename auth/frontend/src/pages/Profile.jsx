import { useState } from 'react';
import api, { parseError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Field, { Alert } from '../components/Field';

export default function Profile() {
  const { user, setUser } = useAuth();
  const [form, setForm] = useState({
    firstName: user.firstName || '', lastName: user.lastName || '',
    universityId: user.universityId || '', department: user.department || '',
    phone: user.phone || '', bio: user.bio || '', avatarUrl: user.avatarUrl || '',
  });
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setMsg({ type: '', text: '' }); setFieldErrors({});
    if (!form.firstName.trim() || !form.lastName.trim()) {
      return setFieldErrors({ firstName: !form.firstName.trim() ? 'Required' : undefined, lastName: !form.lastName.trim() ? 'Required' : undefined });
    }
    setBusy(true);
    try {
      const res = await api.put('/users/profile', form);
      setUser(res.data.data.user);
      setMsg({ type: 'success', text: 'Profile updated' });
    } catch (err) {
      const p = parseError(err);
      setMsg({ type: 'error', text: p.message }); setFieldErrors(p.fieldErrors);
    } finally { setBusy(false); }
  };

  return (
    <main className="card">
      <h1>My profile</h1>
      <p className="muted">{user.email} · <span className="badge">{user.role}</span></p>
      <Alert type={msg.type || 'error'}>{msg.text}</Alert>
      <form onSubmit={submit} noValidate>
        <div className="row">
          <Field label="First name" name="firstName" value={form.firstName} onChange={set} error={fieldErrors.firstName} />
          <Field label="Last name" name="lastName" value={form.lastName} onChange={set} error={fieldErrors.lastName} />
        </div>
        <div className="row">
          <Field label={user.role === 'student' ? 'Student ID' : 'Staff ID'} name="universityId" value={form.universityId} onChange={set} error={fieldErrors.universityId} />
          <Field label="Department" name="department" value={form.department} onChange={set} error={fieldErrors.department} />
        </div>
        <Field label="Phone" name="phone" value={form.phone} onChange={set} error={fieldErrors.phone} />
        <Field label="Avatar URL" name="avatarUrl" value={form.avatarUrl} onChange={set} error={fieldErrors.avatarUrl} placeholder="https://…" />
        <Field label="Bio" error={fieldErrors.bio}>
          <textarea name="bio" rows="4" maxLength="1000" value={form.bio} onChange={set} />
        </Field>
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
    </main>
  );
}
