import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { Spinner } from '@/components/ui';
import AppLayout from '@/components/AppLayout';
import Landing from '@/pages/Landing';
import Dashboard from '@/pages/Dashboard';
import Templates from '@/pages/Templates';
import Exports from '@/pages/Exports';
import Pricing from '@/pages/Pricing';
import Settings from '@/pages/Settings';
import Legal from '@/pages/Legal';

// The editor and admin pages are large, so they download only when opened.
const Editor = lazy(() => import('@/pages/Editor'));
const Admin = lazy(() => import('@/pages/Admin'));

const Loading = () => (
  <div className="h-full flex items-center justify-center">
    <Spinner size={28} />
  </div>
);

function RequireAuth({ children, admin = false }) {
  const { user, loading, login, isAdmin } = useAuth();
  if (loading)
    return (
      <div className="h-full flex items-center justify-center">
        <Spinner size={28} />
      </div>
    );
  if (!user) {
    login();
    return null;
  }
  if (admin && !isAdmin) return <Navigate to="/dashboard" replace />;
  return children;
}

export default function App() {
  useTheme(); // applies the saved theme on load
  return (
    <Suspense fallback={<Loading />}>
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/pricing" element={<Pricing />} />
      <Route path="/terms" element={<Legal page="terms" />} />
      <Route path="/privacy" element={<Legal page="privacy" />} />
      <Route path="/editor/:projectId" element={<RequireAuth><Editor /></RequireAuth>} />
      <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/templates" element={<Templates />} />
        <Route path="/exports" element={<Exports />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/admin" element={<RequireAuth admin><Admin /></RequireAuth>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}
