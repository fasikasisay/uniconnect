import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { parseError } from '../api/client';
import Field, { Alert } from '../components/Field';

const initial = {
  firstName: '', lastName: '', email: '', password: '', confirmPassword: '',
  role: 'student', universityId: '', department: '', adminCode: '',
};

export const validatePassword = (pw) => {
  if (pw.length < 8) return 'At least 8 characters';
  if (!/[a-z]/.test(pw)) return 'Needs a lowercase letter';
  if (!/[A-Z]/.test(pw)) return 'Needs an uppercase letter';
  if (!/\d/.test(pw)) return 'Needs a digit';
  return '';
};

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(initial);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const fe = {};
    if (!form.firstName.trim()) fe.firstName = 'First name is required';
    if (!form.lastName.trim()) fe.lastName = 'Last name is required';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) fe.email = 'Enter a valid email';
    const pwErr = validatePassword(form.password);
    if (pwErr) fe.password = pwErr;
    if (form.password !== form.confirmPassword) fe.confirmPassword = 'Passwords do not match';
    if (form.role === 'admin' && !form.adminCode) fe.adminCode = 'Admin code is required';
    setFieldErrors(fe);
    if (Object.keys(fe).length) return;

    const { confirmPassword, adminCode, ...payload } = form;
    if (form.role === 'admin') payload.adminCode = adminCode;
    setBusy(true);
    try {
      await register(payload);
      navigate('/', { replace: true });
    } catch (err) {
      const p = parseError(err);
      setError(p.message); setFieldErrors(p.fieldErrors);
    } finally { setBusy(false); }
  };

  return (
    <main className="card">
      <h1>Create your account</h1>
      <Alert>{error}</Alert>
      <form onSubmit={submit} noValidate>
        <div className="row">
          <Field label="First name" name="firstName" value={form.firstName} onChange={set} error={fieldErrors.firstName} />
          <Field label="Last name" name="lastName" value={form.lastName} onChange={set} error={fieldErrors.lastName} />
        </div>
        <Field label="Email" name="email" type="email" autoComplete="email" value={form.email} onChange={set} error={fieldErrors.email} />
        <Field label="I am a" error={fieldErrors.role}>
          <select name="role" value={form.role} onChange={set}>
            <option value="student">Student</option>
            <option value="lecturer">Lecturer</option>
            <option value="admin">Administrator</option>
          </select>
        </Field>
        {form.role === 'admin' && (
          <Field label="Admin registration code" name="adminCode" type="password" value={form.adminCode} onChange={set} error={fieldErrors.adminCode} />
        )}
        <div className="row">
          <Field label={form.role === 'student' ? 'Student ID (optional)' : 'Staff ID (optional)'} name="universityId" value={form.universityId} onChange={set} error={fieldErrors.universityId} />
          <Field label="Department (optional)" name="department" value={form.department} onChange={set} error={fieldErrors.department} />
        </div>
        <Field label="Password" name="password" type="password" autoComplete="new-password" value={form.password} onChange={set} error={fieldErrors.password} hint="8+ characters with upper, lower case and a digit" />
        <Field label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" value={form.confirmPassword} onChange={set} error={fieldErrors.confirmPassword} />
        <button className="primary" disabled={busy}>{busy ? 'Creating account…' : 'Register'}</button>
      </form>
      <p className="muted">Already registered? <Link to="/login">Log in</Link></p>
    </main>
  );
}
