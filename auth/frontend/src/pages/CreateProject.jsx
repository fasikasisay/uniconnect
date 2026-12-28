import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { parseError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Field, { Alert } from '../components/Field';

export default function CreateProject() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isStudent = user.role === 'student';

  const [form, setForm] = useState({
    title: '',
    teamName: '',
    description: '',
    supervisorId: '',
  });
  const [supervisors, setSupervisors] = useState([]);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isStudent) return;
    api.get('/projects/supervisors')
      .then((res) => setSupervisors(res.data.data.supervisors))
      .catch((err) => setError(parseError(err).message));
  }, [isStudent]);

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});

    const localErrors = {};
    if (!form.title.trim()) localErrors.title = 'Title is required';
    if (!form.teamName.trim()) localErrors.teamName = 'Team name is required';
    if (Object.keys(localErrors).length) {
      return setFieldErrors(localErrors);
    }

    const payload = {
      title: form.title.trim(),
      teamName: form.teamName.trim(),
      description: form.description.trim() || undefined,
    };
    if (isStudent && form.supervisorId) {
      payload.supervisorId = Number(form.supervisorId);
    }

    setBusy(true);
    try {
      const res = await api.post('/projects', payload);
      navigate(`/projects/${res.data.data.project.id}`);
    } catch (err) {
      const p = parseError(err);
      setError(p.message);
      setFieldErrors(p.fieldErrors);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="card">
      <p style={{ marginTop: 0 }}>
        <Link to="/projects">← Back to projects</Link>
      </p>
      <h1>Create project</h1>
      <p className="muted">
        {isStudent
          ? 'Your project starts as pending. You will be added to the team.'
          : 'As a lecturer, you will start as the supervisor and the project starts as pending.'}
      </p>

      <Alert>{error}</Alert>

      <form onSubmit={submit} noValidate>
        <Field
          label="Project title"
          name="title"
          maxLength="150"
          value={form.title}
          onChange={set}
          error={fieldErrors.title}
        />
        <Field
          label="Team name"
          name="teamName"
          maxLength="100"
          value={form.teamName}
          onChange={set}
          error={fieldErrors.teamName}
        />
        <Field label="Description" error={fieldErrors.description} hint="Optional (max 2000 characters)">
          <textarea
            name="description"
            rows="4"
            maxLength="2000"
            value={form.description}
            onChange={set}
          />
        </Field>

        {isStudent && (
          <Field
            label="Supervisor"
            error={fieldErrors.supervisorId}
            hint="Optional. You can choose or change the supervisor while pending or rejected."
          >
            <select name="supervisorId" value={form.supervisorId} onChange={set}>
              <option value="">Choose later</option>
              {supervisors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.firstName} {s.lastName}
                  {s.department ? ` (${s.department})` : ''}
                </option>
              ))}
            </select>
          </Field>
        )}

        <button className="primary" disabled={busy}>
          {busy ? 'Creating…' : 'Create project'}
        </button>
      </form>
    </main>
  );
}
