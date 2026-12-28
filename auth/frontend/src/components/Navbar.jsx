import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <header className="navbar">
      <Link to="/" className="brand">UCP</Link>
      {user && (
        <nav>
          <NavLink to="/">Home</NavLink>
          <NavLink to="/projects">Projects</NavLink>
          <NavLink to="/invitations">My invitations</NavLink>
          <NavLink to="/profile">Profile</NavLink>
          <NavLink to="/settings">Settings</NavLink>
          {user.role === 'admin' && <NavLink to="/admin/users">Users</NavLink>}
          <span className="badge">{user.role}</span>
          <button className="link" onClick={handleLogout}>Log out</button>
        </nav>
      )}
    </header>
  );
}
