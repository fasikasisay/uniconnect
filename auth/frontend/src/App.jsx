import { Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import ProtectedRoute, { PublicOnlyRoute } from './components/ProtectedRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import Profile from './pages/Profile';
import AccountSettings from './pages/AccountSettings';
import AdminUsers from './pages/AdminUsers';
import Projects from './pages/Projects';
import CreateProject from './pages/CreateProject';
import ProjectDetails from './pages/ProjectDetails';
import TeamManagement from './pages/TeamManagement';
import MyInvitations from './pages/MyInvitations';
import Home, { NotFound, Unauthorized } from './pages/Home';

export default function App() {
  return (
    <>
      <Navbar />
      <Routes>
        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
        </Route>

        {/* Any authenticated user. Other modules: add their routes here. */}
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<Home />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/settings" element={<AccountSettings />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:id" element={<ProjectDetails />} />
          <Route path="/projects/:id/team" element={<TeamManagement />} />
          <Route path="/invitations" element={<MyInvitations />} />
        </Route>

        <Route element={<ProtectedRoute roles={['student', 'lecturer']} />}>
          <Route path="/projects/new" element={<CreateProject />} />
        </Route>

        {/* Role-restricted. Example for lecturers: <ProtectedRoute roles={['lecturer', 'admin']} /> */}
        <Route element={<ProtectedRoute roles={['admin']} />}>
          <Route path="/admin/users" element={<AdminUsers />} />
        </Route>

        <Route path="/unauthorized" element={<Unauthorized />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}
