import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { RoleCode } from '@resqnet/shared-types';
import { useAuthStore } from '@/stores/auth.store';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

interface ProtectedRouteProps {
  allowedRoles?: RoleCode[];
}

export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { user, isInitialized } = useAuthStore();
  const location = useLocation();

  if (!isInitialized) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-card">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-emergency border-t-transparent" />
          <span className="text-sm font-medium text-ink-secondary">
            Verifying emergency session...
          </span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (
    allowedRoles &&
    allowedRoles.length > 0 &&
    !allowedRoles.some((role) => user.roles.includes(role))
  ) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <Alert variant="emergency" className="space-y-3">
          <h2 className="text-base font-bold text-red-900">Access Restricted</h2>
          <p>
            Your account does not hold the required operational role ({allowedRoles.join(', ')})
            for this workspace. All permissions are enforced by the ResQNet backend.
          </p>
          <Button variant="primary" onClick={() => window.history.back()}>
            Go Back
          </Button>
        </Alert>
      </div>
    );
  }

  return <Outlet />;
}
