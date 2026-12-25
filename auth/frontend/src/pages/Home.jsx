import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Home() {
  const { user } = useAuth();
  return (
    <main className="card">
      <h1>Welcome, {user.firstName}</h1>
      <p className="muted">You are signed in as a <span className="badge">{user.role}</span>.</p>
      <p>
        This is the landing page of the authentication module. The other UCP modules plug in here as
        additional protected routes. <Link to="/profile">Edit your profile</Link> or{' '}
        <Link to="/settings">change your password</Link>.
      </p>
    </main>
  );
}

export function Unauthorized() {
  return (
    <main className="card narrow">
      <h1>403 - Not allowed</h1>
      <p>Your role does not have access to this page.</p>
      <Link to="/">Back to home</Link>
    </main>
  );
}

export function NotFound() {
  return (
    <main className="card narrow">
      <h1>404 - Page not found</h1>
      <Link to="/">Back to home</Link>
    </main>
  );
}
