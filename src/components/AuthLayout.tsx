import { Outlet } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';

/**
 * Route wrapper for the pages that need sign-in (the admin pages). Loaded lazily,
 * so the public pages never download or start Firebase Auth.
 */
const AuthLayout = () => {
  // GitHub Pages can't send frame-ancestors, so refuse to render the admin inside a frame.
  if (window.top !== window.self) return null;
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  );
};

export default AuthLayout;
