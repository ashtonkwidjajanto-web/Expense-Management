import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthProvider';
import { isAdmin } from './permissions';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { ListsProvider } from '@/features/lists/ListsProvider';
import { EmptyState } from '@/components/ui/EmptyState';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageSpinner />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!profile) {
    return (
      <EmptyState
        title="Your account isn’t set up yet"
        description="We couldn’t load your profile. Sign out and back in, or ask your administrator to check your invitation."
      />
    );
  }
  return <ListsProvider>{children}</ListsProvider>;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  if (!isAdmin(profile)) {
    return (
      <EmptyState
        title="Administrators only"
        description="You don’t have access to this page."
      />
    );
  }
  return <>{children}</>;
}
