import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { parseError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Field, { Alert } from '../components/Field';

const STATUS_STYLE = {
  pending: { background: '#fff4e5', color: '#9a5b00' },
  approved: { background: '#e8f5ec', color: '#1b7f3b' },
  rejected: { background: '#fdecea', color: '#c62828' },
};

export default function ProjectDetails() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [supervisors, setSupervisors] = useState([]);
  const [editForm, setEditForm] = useState({ title: '', description: '' });
  const [supervisorId, setSupervisorId] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/projects/${id}`);
      const payload = res.data.data;
      setData(payload);
      setEditForm({
        title: payload.project.title || '',
        description: payload.project.description || '',
      });
      setSupervisorId(payload.project.supervisorId ? String(payload.project.supervisorId) : '');
    } catch (err) {
      setMsg({ type: 'error', text: parseError(err).message });
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const project = data?.project;
  const isCreator = project && project.createdBy === user.id;
  const isLocked = project && project.status === 'approved';
  const isSupervisor = project && user.role === 'lecturer' && project.supervisorId === user.id;

  useEffect(() => {
    if (!isCreator || isLocked) return;
    api.get('/projects/supervisors')
      .then((res) => setSupervisors(res.data.data.supervisors))
      .catch(() => {});
  }, [isCreator, isLocked]);

  const runAction = async (fn, successText) => {
    setMsg({ type: '', text: '' });
    setFieldErrors({});
    setBusy(true);
    try {
      await fn();
      if (successText) setMsg({ type: 'success', text: successText });
      await load();
    } catch (err) {
      const p = parseError(err);
      setMsg({ type: 'error', text: p.message });
      setFieldErrors(p.fieldErrors);
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = (e) => {
    e.preventDefault();
    if (!editForm.title.trim()) {
      return setFieldErrors({ title: 'Title is required' });
    }
    runAction(
      () =>
        api.put(`/projects/${id}`, {
          title: editForm.title.trim(),
          description: editForm.description.trim(),
        }),
      'Project updated'
    );
  };

  const saveSupervisor = (e) => {
    e.preventDefault();
    runAction(
      () =>
        api.patch(`/projects/${id}/supervisor`, {
          supervisorId: supervisorId ? Number(supervisorId) : null,
        }),
      'Supervisor updated'
    );
  };

  const resubmit = () => {
    runAction(() => api.post(`/projects/${id}/resubmit`), 'Project sent again for review');
  };

  const review = (action) => {
    if (action === 'reject' && !window.confirm('Reject this project?')) return;
    runAction(
      () =>
        api.post(`/projects/${id}/review`, {
          action,
          ...(action === 'reject' && rejectionReason.trim()
            ? { rejectionReason: rejectionReason.trim() }
            : {}),
        }),
      action === 'approve' ? 'Project approved' : 'Project rejected'
    );
    if (action === 'reject') setRejectionReason('');
  };

  const deleteProject = async () => {
    if (!window.confirm('Delete this project? It will be hidden from the list.')) return;
    setMsg({ type: '', text: '' });
    setBusy(true);
    try {
      await api.delete(`/projects/${id}`);
      navigate('/projects');
    } catch (err) {
      setMsg({ type: 'error', text: parseError(err).message });
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <main className="card wide">
        <p className="muted">Loading project…</p>
      </main>
    );
  }

  if (!project) {
    return (
      <main className="card">
        <p style={{ marginTop: 0 }}>
          <Link to="/projects">← Back to projects</Link>
        </p>
        <Alert>{msg.text || 'Project not found'}</Alert>
      </main>
    );
  }

  return (
    <main className="card wide">
      <p style={{ marginTop: 0 }}>
        <Link to="/projects">← Back to projects</Link>
      </p>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
        <div>
          <h1 style={{ marginBottom: '0.4rem' }}>{project.title}</h1>
          <p className="muted" style={{ marginTop: 0 }}>
            Team: <strong>{data.team?.teamName || '—'}</strong> · Created by{' '}
            {project.creator.firstName} {project.creator.lastName} ({project.creator.role})
          </p>
        </div>
        <span className="badge" style={STATUS_STYLE[project.status]}>
          {project.status}
        </span>
      </div>

      <Alert type={msg.type || 'error'}>{msg.text}</Alert>

      {project.rejectionReason && (
        <Alert type="error">
          <strong>Rejection reason:</strong> {project.rejectionReason}
        </Alert>
      )}

      {isLocked && (
        <p className="muted">This project is approved and locked for editing.</p>
      )}

      <p>
        <strong>Supervisor:</strong>{' '}
        {project.supervisor
          ? `${project.supervisor.firstName} ${project.supervisor.lastName} (${project.supervisor.email})`
          : 'Not assigned'}
      </p>
      <p>
        <strong>Description:</strong> {project.description || <span className="muted">No description yet.</span>}
      </p>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.25rem' }}>
        <h2 style={{ margin: 0 }}>
          Team members ({data.members.length} / {data.maxTeamSize})
        </h2>
        <Link to={`/projects/${project.id}/team`}>
          {isCreator && !isLocked ? 'Manage team' : 'View team'}
        </Link>
      </div>
      {data.members.length === 0 ? (
        <p className="muted">No members in this team yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
            </tr>
          </thead>
          <tbody>
            {data.members.map((m) => (
              <tr key={m.id}>
                <td>
                  {m.firstName} {m.lastName}
                  {m.userId === project.createdBy ? ' (creator)' : ''}
                </td>
                <td>{m.email}</td>
                <td>
                  <span className="badge">{m.role}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {isSupervisor && project.status === 'pending' && (
        <section style={{ marginTop: '2rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
          <h2>Supervisor review</h2>
          <Field
            label="Rejection reason (optional)"
            error={fieldErrors.rejectionReason}
            hint="Only saved if you reject the project."
          >
            <textarea
              rows="3"
              maxLength="1000"
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
            />
          </Field>
          <div className="row">
            <button type="button" className="primary" disabled={busy} onClick={() => review('approve')}>
              Approve project
            </button>
            <button
              type="button"
              className="primary"
              style={{ background: 'var(--danger)' }}
              disabled={busy}
              onClick={() => review('reject')}
            >
              Reject project
            </button>
          </div>
        </section>
      )}

      {isCreator && (
        <section style={{ marginTop: '2rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
          <h2>Creator actions</h2>

          {!isLocked && (
            <>
              <form onSubmit={saveEdit} noValidate>
                <Field
                  label="Project title"
                  name="title"
                  maxLength="150"
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  error={fieldErrors.title}
                />
                <Field label="Description" error={fieldErrors.description}>
                  <textarea
                    name="description"
                    rows="3"
                    maxLength="2000"
                    value={editForm.description}
                    onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  />
                </Field>
                <button className="primary" disabled={busy} style={{ width: 'auto', padding: '0.55rem 1.2rem' }}>
                  Save changes
                </button>
              </form>

              <form onSubmit={saveSupervisor} style={{ marginTop: '1.5rem' }}>
                <Field label="Supervisor" error={fieldErrors.supervisorId}>
                  <select value={supervisorId} onChange={(e) => setSupervisorId(e.target.value)}>
                    <option value="">Not assigned</option>
                    {supervisors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.firstName} {s.lastName}
                        {s.department ? ` (${s.department})` : ''}
                      </option>
                    ))}
                  </select>
                </Field>
                <button className="primary" disabled={busy} style={{ width: 'auto', padding: '0.55rem 1.2rem' }}>
                  Save supervisor
                </button>
              </form>
            </>
          )}

          {project.status === 'rejected' && (
            <div style={{ marginTop: '1.5rem' }}>
              <p className="muted" style={{ marginBottom: '0.5rem' }}>
                When you are ready, send this rejected project again. The old rejection reason will be cleared.
              </p>
              <button
                type="button"
                className="primary"
                disabled={busy}
                style={{ width: 'auto', padding: '0.55rem 1.2rem' }}
                onClick={resubmit}
              >
                Resubmit project
              </button>
            </div>
          )}

          <div style={{ marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
            <button type="button" className="link danger" disabled={busy} onClick={deleteProject}>
              Delete project
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
