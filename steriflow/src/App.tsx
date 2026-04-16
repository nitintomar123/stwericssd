import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { useAuthStore, UserProfile, DEPARTMENTS } from './store/useAuthStore';
import { AppLayout } from './layouts/AppLayout';
import { ErrorBoundary } from './components/ErrorBoundary';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Inventory from './pages/Inventory';
import Users from './pages/Users';
import Logs from './pages/Logs';

import DepartmentDashboard from './pages/DepartmentDashboard';
import DepartmentRequests from './pages/DepartmentRequests';
import ReturnLogs from './pages/ReturnLogs';

function ProtectedRoute({ children, allowedRoles }: { children: React.ReactNode, allowedRoles?: string[] }) {
  const { user, profile, isLoading } = useAuthStore();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-medical-blue"></div>
      </div>
    );
  }

  if (!user || !profile) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(profile.role)) {
    if (DEPARTMENTS.includes(profile.role as any)) {
      return <Navigate to="/department-dashboard" replace />;
    } else if (['Admin', 'Manager', 'Incharge', 'Staff'].includes(profile.role)) {
      return <Navigate to="/dashboard" replace />;
    } else {
      // Fallback for invalid/missing roles to prevent infinite loops
      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 p-4">
          <div className="max-w-md w-full bg-white rounded-lg shadow-lg p-6 text-center">
            <h2 className="text-2xl font-bold text-red-600 mb-2">Access Denied</h2>
            <p className="text-gray-600 mb-6">Your account does not have a valid role assigned. Please contact an administrator.</p>
            <button
              onClick={() => auth.signOut()}
              className="w-full bg-medical-blue text-white py-2 px-4 rounded-md hover:bg-blue-700 transition-colors"
            >
              Sign Out
            </button>
          </div>
        </div>
      );
    }
  }

  return <AppLayout>{children}</AppLayout>;
}

export default function App() {
  const { user, profile, setUser, setProfile, setLoading } = useAuthStore();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setLoading(true);
        setUser(firebaseUser);
        try {
          const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
          if (userDoc.exists()) {
            setProfile(userDoc.data() as UserProfile);
          } else {
            // User exists in Auth but not in Firestore
            console.warn("User exists in Auth but not in Firestore");
            
            // Auto-bootstrap admin if it's the admin email
            if (firebaseUser.email === 'admin@steriflow.com') {
              const adminProfile: UserProfile = {
                uid: firebaseUser.uid,
                name: 'System Admin',
                email: firebaseUser.email,
                employee_id: '784082',
                role: 'Admin',
                created_at: new Date().toISOString(),
                is_active: true
              };
              await setDoc(doc(db, 'users', firebaseUser.uid), adminProfile);
              setProfile(adminProfile);
            } else {
              setProfile(null);
            }
          }
        } catch (error) {
          console.error("Error fetching user profile:", error);
          setProfile(null);
        }
      } else {
        setUser(null);
        setProfile(null);
      }
      
      setLoading(false);
    });

    return () => unsubscribe();
  }, [setUser, setProfile, setLoading]);

  return (
    <ErrorBoundary>
      <Router>
        <Routes>
          <Route path="/login" element={
            user && profile ? (
              DEPARTMENTS.includes(profile.role as any) ? <Navigate to="/department-dashboard" replace /> : <Navigate to="/dashboard" replace />
            ) : <Login />
          } />
          
          <Route path="/dashboard" element={
            <ProtectedRoute allowedRoles={['Admin', 'Manager', 'Incharge', 'Staff']}>
              <Dashboard />
            </ProtectedRoute>
          } />
          
          <Route path="/department-dashboard" element={
            <ProtectedRoute allowedRoles={[...DEPARTMENTS]}>
              <DepartmentDashboard />
            </ProtectedRoute>
          } />
          
          <Route path="/department-requests" element={
            <ProtectedRoute allowedRoles={['Admin', 'Manager', 'Incharge', ...DEPARTMENTS]}>
              <DepartmentRequests />
            </ProtectedRoute>
          } />
          
          <Route path="/return-logs" element={
            <ProtectedRoute allowedRoles={['Admin', 'Manager', 'Incharge', ...DEPARTMENTS]}>
              <ReturnLogs />
            </ProtectedRoute>
          } />
          
          <Route path="/inventory" element={
            <ProtectedRoute allowedRoles={['Manager', 'Incharge']}>
              <Inventory />
            </ProtectedRoute>
          } />
          
          <Route path="/users" element={
            <ProtectedRoute allowedRoles={['Admin', 'Manager', 'Incharge']}>
              <Users />
            </ProtectedRoute>
          } />

          <Route path="/logs" element={
            <ProtectedRoute allowedRoles={['Admin', 'Manager', 'Incharge']}>
              <Logs />
            </ProtectedRoute>
          } />
          
          {/* Default redirect */}
          <Route path="*" element={
            <ProtectedRoute>
              {profile && DEPARTMENTS.includes(profile.role as any) ? <Navigate to="/department-dashboard" replace /> : <Navigate to="/dashboard" replace />}
            </ProtectedRoute>
          } />
        </Routes>
      </Router>
    </ErrorBoundary>
  );
}

