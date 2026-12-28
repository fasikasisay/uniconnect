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

export default function TeamManagement() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [teamName, setTeamName] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/projects/${id}/team`);
      setData(res.data.data);
      setTeamName(res.data.data.team?.teamName || '');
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

  const rename = (e) => {
    e.preventDefault();
    if (!teamName.trim()) {
      return setFieldErrors({ teamName: 'Team name is required' });
    }
    runAction(
      () => api.put(`/projects/${id}/team`, { teamName: teamName.trim() }),
      'Team name updated'
    );
  };

  const removeMember = (member) => {
    const label = `${member.firstName} ${member.lastName}`;
    if (!window.confirm(`Remove ${label} from the team?`)) return;
    runAction(() => api.delete(`/projects/${id}/members/${member.userId}`), 'Member removed');
  };

  const leaveTeam = async () => {
    if (!window.confirm('Leave this team?')) return;
    setMsg({ type: '', text: '' });
    setBusy(true);
    try {
      await api.post(`/projects/${id}/leave`);
      navigate('/projects');
    } catch (err) {
      setMsg({ type: 'error', text: parseError(err).message });
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <main className="card wide">
        <p className="muted">Loading team…</p>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="card">
        <p style={{ marginTop: 0 }}>
          <Link to="/projects">← Back to projects</Link>
        </p>
        <Alert>{msg.text || 'Team not found'}</Alert>
      </main>
    );
  }

  const { project, team, members, memberCount, maxTeamSize } = data;
  const isCreator = project.createdBy === user.id;
  const isLocked = project.status === 'approved';
  const isMember = members.some((m) => m.userId === user.id);
  const canLeave = isMember && !isCreator && !isLocked;

  return (
    <main className="card wide">
      <p style={{ marginTop: 0 }}>
        <Link to={`/projects/${id}`}>← Back to project</Link>
      </p>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
        <div>
          <h1 style={{ marginBottom: '0.3rem' }}>{team?.teamName || 'Team'}</h1>
          <p className="muted" style={{ marginTop: 0 }}>
            Project: <strong>{project.title}</strong> · {memberCount} / {maxTeamSize} members
          </p>
        </div>
        <span className="badge" style={STATUS_STYLE[project.status]}>
          {project.status}
        </span>
      </div>

      <Alert type={msg.type || 'error'}>{msg.text}</Alert>

      {isLocked && (
        <p className="muted">
          This project is approved. The team name and members are locked.
        </p>
      )}

      {isCreator && !isLocked && (
        <form onSubmit={rename} noValidate style={{ marginBottom: '1.5rem' }}>
          <Field
            label="Team name"
            name="teamName"
            maxLength="100"
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            error={fieldErrors.teamName}
          />
          <button className="primary" disabled={busy} style={{ width: 'auto', padding: '0.55rem 1.2rem' }}>
            Save team name
          </button>
        </form>
      )}

      <h2>
        Members ({memberCount} / {maxTeamSize})
      </h2>
      {members.length === 0 ? (
        <p className="muted">No members in this team yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id}>
                <td>
                  {m.firstName} {m.lastName}
                  {m.userId === project.createdBy ? ' (creator)' : ''}
                </td>
                <td>{m.email}</td>
                <td>
                  <span className="badge">{m.role}</span>
                </td>
                <td className="actions">
                  {isCreator && !isLocked && m.userId !== project.createdBy && (
                    <button
                      type="button"
                      className="link danger"
                      disabled={busy}
                      onClick={() => removeMember(m)}
                    >
                      Remove
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {canLeave && (
        <div style={{ marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
          <button type="button" className="link danger" disabled={busy} onClick={leaveTeam}>
            Leave team
          </button>
        </div>
      )}
    </main>
  );
}
