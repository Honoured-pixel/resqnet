import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Users } from 'lucide-react';
import { AuditLogDto, PaginationMeta, RoleCode } from '@resqnet/shared-types';
import { apiRequest } from '@/lib/api-client';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  roles: RoleCode[];
  createdAt: string;
}

export function AdminWorkspacePage() {
  const queryClient = useQueryClient();

  const usersQuery = useQuery({
    queryKey: ['admin', 'users'],
    queryFn: () =>
      apiRequest<{ items: AdminUserRow[]; pagination: PaginationMeta }>(
        '/admin/users?limit=25',
      ),
  });

  const auditQuery = useQuery({
    queryKey: ['admin', 'audit-logs'],
    queryFn: () =>
      apiRequest<{ items: AuditLogDto[]; pagination: PaginationMeta }>(
        '/admin/audit-logs?limit=15',
      ),
  });

  const toggleRoleMutation = useMutation({
    mutationFn: ({ userId, roles }: { userId: string; roles: RoleCode[] }) =>
      apiRequest(`/admin/users/${userId}/roles`, {
        method: 'PATCH',
        body: JSON.stringify({ roles }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
  });

  const handleToggleRole = (user: AdminUserRow, role: RoleCode) => {
    const hasRole = user.roles.includes(role);
    const nextRoles = hasRole
      ? user.roles.filter((r) => r !== role)
      : [...user.roles, role];
    if (nextRoles.length === 0) return;
    toggleRoleMutation.mutate({ userId: user.id, roles: nextRoles });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink-primary">System Administration</h1>
        <p className="text-sm text-ink-secondary">
          Manage role-based access control and review immutable audit logs.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emergency" />
            User & Role Directory
          </CardTitle>
          <CardDescription>
            All role changes are persisted in PostgreSQL and recorded in audit_logs.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {usersQuery.isLoading ? (
            <p className="text-sm text-ink-secondary">Loading users...</p>
          ) : usersQuery.isError ? (
            <Alert variant="emergency">Unable to load user directory.</Alert>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-ink-secondary">
                  <tr>
                    <th className="py-2.5 pr-4">User</th>
                    <th className="py-2.5 pr-4">Active Roles</th>
                    <th className="py-2.5">Quick Role Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usersQuery.data?.items.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-ink-primary">{u.fullName}</p>
                        <p className="text-xs text-ink-secondary">{u.email}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-1">
                          {u.roles.map((r) => (
                            <Badge key={r} tone="red">
                              {r}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {[RoleCode.VOLUNTEER, RoleCode.COORDINATOR].map((role) => (
                            <Button
                              key={role}
                              size="sm"
                              variant={u.roles.includes(role) ? 'secondary' : 'outline'}
                              disabled={toggleRoleMutation.isPending}
                              onClick={() => handleToggleRole(u, role)}
                            >
                              {u.roles.includes(role) ? `Remove ${role}` : `Grant ${role}`}
                            </Button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emergency" />
            Recent Security Audit Trail
          </CardTitle>
          <CardDescription>Immutable backend activity log</CardDescription>
        </CardHeader>
        <CardContent>
          {auditQuery.isLoading ? (
            <p className="text-sm text-ink-secondary">Loading audit logs...</p>
          ) : auditQuery.isError ? (
            <Alert variant="emergency">Unable to load audit logs.</Alert>
          ) : auditQuery.data && auditQuery.data.items.length > 0 ? (
            <ul className="divide-y divide-slate-100 text-xs">
              {auditQuery.data.items.map((log) => (
                <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <span className="font-semibold text-ink-primary">{log.action}</span>
                    <span className="ml-2 text-ink-secondary">
                      ({log.entityType}
                      {log.entityId ? `:${log.entityId.slice(0, 8)}` : ''})
                    </span>
                  </div>
                  <span className="text-ink-secondary">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-secondary">No audit entries recorded yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
