import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { AuthUserDto } from '@resqnet/shared-types';
import { UpdateProfileInput, updateProfileSchema } from '@resqnet/validation';
import { CheckCircle2, LogOut } from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';

export function ProfilePage() {
  const { user, setUser, clearSession } = useAuthStore();
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<UpdateProfileInput>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: {
      fullName: user?.fullName ?? '',
      phone: user?.phone ?? null,
      preferredLanguage: user?.preferredLanguage ?? 'en',
      emergencyContactName: user?.citizenProfile?.emergencyContactName ?? '',
      emergencyContactPhone: user?.citizenProfile?.emergencyContactPhone ?? null,
      accessibilityNotes: user?.citizenProfile?.accessibilityNotes ?? '',
      defaultRegion: user?.citizenProfile?.defaultRegion ?? '',
    },
  });

  const logoutAllMutation = useMutation({
    mutationFn: () => apiRequest('/auth/logout-all', { method: 'POST' }),
    onSuccess: () => {
      clearSession();
    },
  });

  const onSubmit = async (values: UpdateProfileInput) => {
    setSavedMessage(null);
    setErrorMessage(null);
    try {
      const updated = await apiRequest<AuthUserDto>('/users/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          ...values,
          phone: values.phone || null,
          emergencyContactPhone: values.emergencyContactPhone || null,
        }),
      });
      setUser(updated);
      setSavedMessage('Profile and emergency contact preferences saved.');
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Unable to save profile updates.',
      );
    }
  };

  if (!user) return null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-xl">Account & Emergency Profile</CardTitle>
              <CardDescription>
                Manage your emergency contact and accessibility information.
              </CardDescription>
            </div>
            <div className="flex gap-1.5">
              {user.roles.map((r) => (
                <Badge key={r} tone="red">
                  {r}
                </Badge>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {savedMessage && (
              <Alert variant="success" className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-status-success" />
                <span>{savedMessage}</span>
              </Alert>
            )}
            {errorMessage && <Alert variant="emergency">{errorMessage}</Alert>}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="prof-name">Full Name</Label>
                <Input id="prof-name" {...register('fullName')} />
                {errors.fullName && (
                  <p className="text-xs text-priority-critical">{errors.fullName.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prof-phone">Phone</Label>
                <Input id="prof-phone" {...register('phone')} />
                {errors.phone && (
                  <p className="text-xs text-priority-critical">{errors.phone.message}</p>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="prof-ec-name">Emergency Contact Name</Label>
                <Input id="prof-ec-name" {...register('emergencyContactName')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prof-ec-phone">Emergency Contact Phone</Label>
                <Input id="prof-ec-phone" {...register('emergencyContactPhone')} />
                {errors.emergencyContactPhone && (
                  <p className="text-xs text-priority-critical">
                    {errors.emergencyContactPhone.message}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prof-region">Default Region / District</Label>
              <Input id="prof-region" {...register('defaultRegion')} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prof-access">Voluntary Accessibility / Medical Notes</Label>
              <Input
                id="prof-access"
                placeholder="e.g., Wheelchair user, oxygen concentrator needed"
                {...register('accessibilityNotes')}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : 'Save Changes'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => logoutAllMutation.mutate()}
                disabled={logoutAllMutation.isPending}
              >
                <LogOut className="h-4 w-4" />
                Sign Out All Devices
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
