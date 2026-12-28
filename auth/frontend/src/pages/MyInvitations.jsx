import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { parseError } from '../api/client';
import { Alert } from '../components/Field';

const INV_STYLE = {
  pending: { background: '#fff4e5', color: '#9a5b00' },
  accepted: { background: '#e8f5ec', color: '#1b7f3b' },
  rejected: { background: '#fdecea', color: '#c62828' },
  cancelled: { background: '#eef0f4', color: '#667085' },
};

export default function MyInvitations() {
  const [invitations, setInvitations] = useState([]);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [acceptedProjectId, setAcceptedProjectId] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/invitations', {
        params: { status: status || undefined },
      });
      setInvitations(res.data.data.invitations);
    } catch (err) {
      setMsg({ type: 'error', text: parseError(err).message });
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  const respond = async (inv, action) => {
    if (action === 'reject' && !window.confirm(`Reject invitation to "${inv.projectTitle}"?`)) return;
    setMsg({ type: '', text: '' });
    setAcceptedProjectId(null);
    setBusy(true);
    try {
      await api.post(`/invitations/${inv.id}/respond`, { action });
      if (action === 'accept') {
        setAcceptedProjectId(inv.projectId);
        setMsg({ type: 'success', text: `You joined "${inv.projectTitle}".` });
      } else {
        setMsg({ type: 'success', text: 'Invitation rejected.' });
      }
      await load();
    } catch (err) {
      setMsg({ type: 'error', text: parseError(err).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="card wide">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h1 style={{ margin: 0 }}>My invitations</h1>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="accepted">Accepted</option>
          <option value="rejected">Rejected</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      <Alert type={msg.type || 'error'}>
        {msg.text}
        {acceptedProjectId && (
          <>
            {' '}
            <Link to={`/projects/${acceptedProjectId}/team`}>Open team page</Link>
          </>
        )}
      </Alert>

      {loading ? (
        <p className="muted">Loading invitations…</p>
      ) : invitations.length === 0 ? (
        <p className="muted">No invitations found.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Project</th>
              <th>Team</th>
              <th>Invited by</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {invitations.map((inv) => (
              <tr key={inv.id}>
                <td>
                  {inv.status === 'accepted' ? (
                    <Link to={`/projects/${inv.projectId}`}>{inv.projectTitle}</Link>
                  ) : (
                    inv.projectTitle
                  )}
                </td>
                <td>{inv.teamName || '—'}</td>
                <td>{inv.inviter.firstName} {inv.inviter.lastName}</td>
                <td>
                  <span className="badge" style={INV_STYLE[inv.status]}>
                    {inv.status}
                  </span>
                </td>
                <td className="actions">
                  {inv.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        className="link"
                        disabled={busy}
                        onClick={() => respond(inv, 'accept')}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className="link danger"
                        disabled={busy}
                        onClick={() => respond(inv, 'reject')}
                      >
                        Reject
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
