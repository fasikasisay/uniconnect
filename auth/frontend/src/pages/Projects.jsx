import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { parseError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Alert } from '../components/Field';

const STATUS_STYLE = {
  pending: { background: '#fff4e5', color: '#9a5b00' },
  approved: { background: '#e8f5ec', color: '#1b7f3b' },
  rejected: { background: '#fdecea', color: '#c62828' },
};

export default function Projects() {
  const { user } = useAuth();
  const [data, setData] = useState({
    projects: [],
    pagination: { page: 1, pages: 1, total: 0 },
    maxTeamSize: 6,
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/projects', {
        params: {
          page,
          limit: 10,
          search: search || undefined,
          status: status || undefined,
        },
      });
      setData(res.data.data);
      setError('');
    } catch (err) {
      setError(parseError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => {
    load();
  }, [load]);

  const canCreate = user.role === 'student' || user.role === 'lecturer';

  return (
    <main className="card wide">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h1 style={{ margin: 0 }}>
          Projects <span className="muted">({data.pagination.total})</span>
        </h1>
        {canCreate && (
          <Link to="/projects/new" style={{ textDecoration: 'none' }}>
            <button type="button" className="primary" style={{ width: 'auto', padding: '0.55rem 1rem' }}>
              New project
            </button>
          </Link>
        )}
      </div>

      <Alert>{error}</Alert>

      <div className="row" style={{ marginBottom: '0.5rem' }}>
        <input
          className="search"
          placeholder="Search title, description, or team name…"
          value={search}
          onChange={(e) => {
            setPage(1);
            setSearch(e.target.value);
          }}
        />
        <select
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value);
          }}
        >
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {loading ? (
        <p className="muted">Loading projects…</p>
      ) : data.projects.length === 0 ? (
        <p className="muted">No projects found.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Title</th>
              <th>Team</th>
              <th>Supervisor</th>
              <th>Status</th>
              <th>Members</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.projects.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link to={`/projects/${p.id}`}>{p.title}</Link>
                </td>
                <td>{p.team?.teamName || '—'}</td>
                <td>
                  {p.supervisor
                    ? `${p.supervisor.firstName} ${p.supervisor.lastName}`
                    : <span className="muted">Not assigned</span>}
                </td>
                <td>
                  <span className="badge" style={STATUS_STYLE[p.status]}>
                    {p.status}
                  </span>
                </td>
                <td>
                  {p.memberCount} / {data.maxTeamSize}
                </td>
                <td>
                  <Link to={`/projects/${p.id}`}>View</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="pager">
        <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        <span>
          Page {data.pagination.page} of {data.pagination.pages || 1}
        </span>
        <button type="button" disabled={page >= data.pagination.pages} onClick={() => setPage(page + 1)}>
          Next
        </button>
      </div>
    </main>
  );
}
