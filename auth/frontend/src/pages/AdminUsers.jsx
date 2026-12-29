import { useCallback, useEffect, useState } from 'react';
import api, { parseError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Alert } from '../components/Field';

// Admin-only page (route guarded by <ProtectedRoute roles={['admin']} />).
export default function AdminUsers() {
  const { user: me } = useAuth();
  const [data, setData] = useState({ users: [], pagination: { page: 1, pages: 1, total: 0 } });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.get('/users', { params: { page, limit: 10, search: search || undefined } });
      setData(res.data.data);
      setError('');
    } catch (err) { setError(parseError(err).message); }
  }, [page, search]);

  useEffect(() => { load(); }, [load]);

  const act = async (fn) => {
    try { await fn(); await load(); } catch (err) { setError(parseError(err).message); }
  };

  return (
    <main className="card wide">
      <h1>Users <span className="muted">({data.pagination.total})</span></h1>
      <Alert>{error}</Alert>
      <input className="search" placeholder="Search name or email…" value={search} onChange={(e) => { setPage(1); setSearch(e.target.value); }} />
      <table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th /></tr></thead>
        <tbody>
          {data.users.map((u) => (
            <tr key={u.id}>
              <td>{u.firstName} {u.lastName}</td>
              <td>{u.email}</td>
              <td>
                <select value={u.role} disabled={u.id === me.id} onChange={(e) => act(() => api.patch(`/users/${u.id}/role`, { role: e.target.value }))}>
                  <option value="student">student</option>
                  <option value="lecturer">lecturer</option>
                  <option value="admin">admin</option>
                </select>
              </td>
              <td>{u.isActive ? 'Active' : 'Deactivated'}</td>
              <td className="actions">
                <button className="link" disabled={u.id === me.id} onClick={() => act(() => api.patch(`/users/${u.id}/status`, { isActive: !u.isActive }))}>
                  {u.isActive ? 'Deactivate' : 'Activate'}
                </button>
                <button className="link danger" disabled={u.id === me.id} onClick={() => window.confirm(`Delete ${u.email}?`) && act(() => api.delete(`/users/${u.id}`))}>
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="pager">
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {data.pagination.page} of {data.pagination.pages || 1}</span>
        <button disabled={page >= data.pagination.pages} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </main>
  );
}
