import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RoleCode } from '@resqnet/shared-types';
import { bootstrapSession } from '@/lib/api-client';
import { AppShell } from '@/components/layout/AppShell';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { CitizenHomePage } from '@/features/citizen/CitizenHomePage';
import { IncidentConfirmationPage } from '@/features/citizen/IncidentConfirmationPage';
import { MyIncidentsPage } from '@/features/citizen/MyIncidentsPage';
import { SosFormPage } from '@/features/citizen/SosFormPage';
import { LiveEmergencyMapPage } from '@/features/map/LiveEmergencyMapPage';
import { AdminWorkspacePage } from '@/features/operations/AdminWorkspacePage';
import { CoordinatorWorkspacePage } from '@/features/operations/CoordinatorWorkspacePage';
import { VolunteerWorkspacePage } from '@/features/operations/VolunteerWorkspacePage';
import { ProfilePage } from '@/features/profile/ProfilePage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<CitizenHomePage />} />
        <Route path="/map" element={<LiveEmergencyMapPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        <Route element={<ProtectedRoute />}>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/sos/new" element={<SosFormPage />} />
          <Route path="/incidents" element={<MyIncidentsPage />} />
          <Route path="/incidents/:id" element={<IncidentConfirmationPage />} />
        </Route>

        <Route
          element={
            <ProtectedRoute allowedRoles={[RoleCode.VOLUNTEER, RoleCode.ADMINISTRATOR]} />
          }
        >
          <Route path="/volunteer" element={<VolunteerWorkspacePage />} />
        </Route>

        <Route
          element={
            <ProtectedRoute allowedRoles={[RoleCode.COORDINATOR, RoleCode.ADMINISTRATOR]} />
          }
        >
          <Route path="/coordinator" element={<CoordinatorWorkspacePage />} />
        </Route>

        <Route element={<ProtectedRoute allowedRoles={[RoleCode.ADMINISTRATOR]} />}>
          <Route path="/admin" element={<AdminWorkspacePage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  useEffect(() => {
    void bootstrapSession();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
