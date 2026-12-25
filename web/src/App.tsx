import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './auth/ProtectedRoute';
import { useAuth } from './auth/AuthContext';
import Header from './components/Header';
import LoginPage from './pages/LoginPage';
import SensorsPage from './pages/SensorsPage';
import SensorDetailPage from './pages/SensorDetailPage';
import RulesPage from './pages/RulesPage';
import AlertsPage from './pages/AlertsPage';
import DashboardPage from './pages/DashboardPage';
import ConsolePage from './pages/ConsolePage';
import CommandPalette from './components/CommandPalette';
import AlertWatcher from './components/AlertWatcher';
import type { ReactNode } from 'react';

function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="layout">
      <Header />
      <main className="content">{children}</main>
    </div>
  );
}

export default function App() {
  const { user } = useAuth();
  return (
    <>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout>
              <Navigate to={user ? '/dashboard' : '/login'} replace />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <Layout>
              <DashboardPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/console"
        element={
          <ProtectedRoute>
            <Layout>
              <ConsolePage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/sensors"
        element={
          <ProtectedRoute>
            <Layout>
              <SensorsPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/sensors/:id"
        element={
          <ProtectedRoute>
            <Layout>
              <SensorDetailPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/rules"
        element={
          <ProtectedRoute>
            <Layout>
              <RulesPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/alerts"
        element={
          <ProtectedRoute>
            <Layout>
              <AlertsPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/sensors" replace />} />
    </Routes>
    <CommandPalette />
    <AlertWatcher />
    </>
  );
}
