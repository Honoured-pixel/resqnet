import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  FileWarning,
  Home,
  LogIn,
  LogOut,
  Map as MapIcon,
  Menu,
  ShieldCheck,
  UserCircle,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { RoleCode } from '@resqnet/shared-types';
import { cn } from '@resqnet/ui';
import { apiRequest } from '@/lib/api-client';
import { connectRealtimeSocket, disconnectRealtimeSocket } from '@/lib/socket-client';
import { useSosSync } from '@/hooks/useSosSync';
import { useAuthStore } from '@/stores/auth.store';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ResqnetLogo } from './ResqnetLogo';

export function AppShell() {
  const { user, accessToken, clearSession } = useAuthStore();
  useSosSync();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);

  useEffect(() => {
    if (!accessToken) {
      disconnectRealtimeSocket();
      setSocketConnected(false);
      return;
    }

    const socket = connectRealtimeSocket(accessToken);
    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      disconnectRealtimeSocket();
    };
  }, [accessToken]);

  const handleLogout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
    } catch {
      // Ignore network errors on logout and clear local session
    } finally {
      clearSession();
      disconnectRealtimeSocket();
      navigate('/login');
    }
  };

  const roles = user?.roles ?? [];
  const canVolunteer =
    roles.includes(RoleCode.VOLUNTEER) || roles.includes(RoleCode.ADMINISTRATOR);
  const canCoordinate =
    roles.includes(RoleCode.COORDINATOR) || roles.includes(RoleCode.ADMINISTRATOR);
  const isAdmin = roles.includes(RoleCode.ADMINISTRATOR);

  const navItems = [
    { to: '/', label: 'Emergency Home', icon: Home, show: true },
    { to: '/map', label: 'Live Map', icon: MapIcon, show: true },
    { to: '/incidents', label: 'My SOS Reports', icon: FileWarning, show: Boolean(user) },
    { to: '/volunteer', label: 'Volunteer Desk', icon: Users, show: canVolunteer },
    { to: '/coordinator', label: 'Command Center', icon: Activity, show: canCoordinate },
    { to: '/admin', label: 'Administration', icon: ShieldCheck, show: isAdmin },
    { to: '/profile', label: 'My Profile', icon: UserCircle, show: Boolean(user) },
  ].filter((item) => item.show);

  return (
    <div className="min-h-screen bg-surface-secondary text-ink-primary flex flex-col lg:flex-row">
      {/* Desktop & Tablet Collapsible Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 w-64 transform border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
          <Link to="/" onClick={() => setSidebarOpen(false)}>
            <ResqnetLogo />
          </Link>
          <button
            type="button"
            className="rounded-lg p-1.5 text-ink-secondary hover:bg-surface-secondary lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex flex-col gap-1 p-4" aria-label="Primary Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-emergency-soft text-emergency-dark font-semibold'
                      : 'text-ink-secondary hover:bg-surface-secondary hover:text-ink-primary',
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="mt-auto border-t border-slate-100 p-4">
          {user ? (
            <div className="space-y-3">
              <div className="rounded-xl bg-surface-secondary p-3">
                <p className="truncate text-sm font-semibold text-ink-primary">
                  {user.fullName}
                </p>
                <p className="truncate text-xs text-ink-secondary">{user.email}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {user.roles.map((role) => (
                    <Badge key={role} tone="red">
                      {role}
                    </Badge>
                  ))}
                </div>
              </div>
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={handleLogout}
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <Link to="/login" onClick={() => setSidebarOpen(false)} className="block">
                <Button variant="primary" className="w-full">
                  <LogIn className="h-4 w-4" />
                  Sign In
                </Button>
              </Link>
              <Link to="/register" onClick={() => setSidebarOpen(false)} className="block">
                <Button variant="outline" className="w-full">
                  Create Account
                </Button>
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Overlay for mobile/tablet drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border border-slate-200 p-2 text-ink-primary hover:bg-surface-secondary lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden">
              <Link to="/">
                <ResqnetLogo />
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user ? (
              <Badge tone={socketConnected ? 'green' : 'slate'}>
                {socketConnected ? (
                  <>
                    <Wifi className="h-3.5 w-3.5" /> Live Connected
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3.5 w-3.5" /> Reconnecting
                  </>
                )}
              </Badge>
            ) : (
              <Link to="/login" className="hidden sm:block">
                <Button size="sm" variant="secondary">
                  Citizen / Responder Sign In
                </Button>
              </Link>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="fixed bottom-0 inset-x-0 z-30 flex h-16 items-center justify-around border-t border-slate-200 bg-white px-2 lg:hidden"
      >
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center gap-1 px-3 py-1 text-xs font-medium',
              isActive ? 'text-emergency' : 'text-ink-secondary',
            )
          }
        >
          <Home className="h-5 w-5" />
          <span>SOS Home</span>
        </NavLink>

        <NavLink
          to="/map"
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center gap-1 px-3 py-1 text-xs font-medium',
              isActive ? 'text-emergency' : 'text-ink-secondary',
            )
          }
        >
          <MapIcon className="h-5 w-5" />
          <span>Live Map</span>
        </NavLink>

        {canVolunteer && (
          <NavLink
            to="/volunteer"
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-1 px-3 py-1 text-xs font-medium',
                isActive ? 'text-emergency' : 'text-ink-secondary',
              )
            }
          >
            <Users className="h-5 w-5" />
            <span>Volunteer</span>
          </NavLink>
        )}

        {canCoordinate && (
          <NavLink
            to="/coordinator"
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-1 px-3 py-1 text-xs font-medium',
                isActive ? 'text-emergency' : 'text-ink-secondary',
              )
            }
          >
            <Activity className="h-5 w-5" />
            <span>Command</span>
          </NavLink>
        )}

        <NavLink
          to={user ? '/profile' : '/login'}
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center gap-1 px-3 py-1 text-xs font-medium',
              isActive ? 'text-emergency' : 'text-ink-secondary',
            )
          }
        >
          <UserCircle className="h-5 w-5" />
          <span>{user ? 'Profile' : 'Sign In'}</span>
        </NavLink>
      </nav>
    </div>
  );
}
