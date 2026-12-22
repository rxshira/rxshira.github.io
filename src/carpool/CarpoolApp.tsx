import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import CarpoolAuthGate from './pages/CarpoolAuthGate';
import Dashboard from './pages/Dashboard';
import ProfileForm from './pages/ProfileForm';
import CarpoolAdmin from './pages/CarpoolAdmin';
import CarpoolGuard from './components/CarpoolGuard';
import { useAuth } from '../context/AuthContext';

const CarpoolApp = () => {
  const { user, loading } = useAuth();

  return (
    <div className="carpool-root">
      <Routes>
        {/* Main entry: Redirect to map if logged in, otherwise show Auth Gate */}
        <Route 
          path="/" 
          element={
            loading ? null : user ? <Navigate to="/carpool/map" replace /> : <CarpoolAuthGate />
          } 
        />
        
        {/* Intern-facing map view */}
        <Route 
          path="/map" 
          element={
            <CarpoolGuard>
              <Dashboard />
            </CarpoolGuard>
          } 
        />
        
        {/* Intern profile setup */}
        <Route 
          path="/profile" 
          element={
            <CarpoolGuard requireApproval={false}>
              <ProfileForm />
            </CarpoolGuard>
          } 
        />

        {/* STRICT ADMIN ONLY: the guard waits for auth before deciding, so a
            refresh on /carpool/admin doesn't bounce the admin to the map.
            Firestore rules enforce this server-side as well. */}
        <Route 
          path="/admin" 
          element={
            <CarpoolGuard requireAdmin>
              <CarpoolAdmin />
            </CarpoolGuard>
          } 
        />

        {/* Catch-all for legacy /dashboard link */}
        <Route path="/dashboard" element={<Navigate to="/carpool/map" replace />} />
      </Routes>
    </div>
  );
};

export default CarpoolApp;
