import { Outlet } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';

/**
 * Route wrapper for the pages that need sign-in (admin, carpool). Loaded lazily,
 * so the public pages never download or start Firebase Auth.
 */
const AuthLayout = () => (
  <AuthProvider>
    <Outlet />
  </AuthProvider>
);

export default AuthLayout;
