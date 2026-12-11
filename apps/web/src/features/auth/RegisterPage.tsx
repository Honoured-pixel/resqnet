import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AuthSessionResponseDto } from '@resqnet/shared-types';
import { RegisterFormInput, RegisterInput, registerSchema } from '@resqnet/validation';
import { cn } from '@resqnet/ui';
import { AlertTriangle, Shield, User } from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';
import { ResqnetLogo } from '@/components/layout/ResqnetLogo';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';

export function RegisterPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormInput, unknown, RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      password: '',
      accountType: 'CITIZEN',
      preferredLanguage: 'en',
    },
  });

  const accountType = watch('accountType') ?? 'CITIZEN';

  const onSubmit = async (values: RegisterInput) => {
    setServerError(null);
    try {
      const session = await apiRequest<AuthSessionResponseDto>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(values),
        skipAuthRefresh: true,
      });
      setSession(session.user, session.accessToken);
      navigate(accountType === 'VOLUNTEER' ? '/volunteer' : '/', { replace: true });
    } catch (err) {
      setServerError(
        err instanceof ApiClientError
          ? err.message
          : 'Registration failed. Please check your details and try again.',
      );
    }
  };

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-5 py-6">
      <div className="flex justify-center">
        <ResqnetLogo />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Create ResQNet Account</CardTitle>
          <CardDescription>
            Register as a citizen seeking assistance or apply as a verified local responder.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            {serverError && (
              <Alert variant="emergency" className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-emergency" />
                <span>{serverError}</span>
              </Alert>
            )}

            <div className="space-y-2">
              <Label>Account Role</Label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setValue('accountType', 'CITIZEN')}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl border p-3 text-left transition-colors',
                    accountType === 'CITIZEN'
                      ? 'border-emergency bg-emergency-soft text-emergency-dark'
                      : 'border-slate-200 bg-white text-ink-secondary hover:bg-surface-secondary',
                  )}
                >
                  <User className="h-5 w-5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold">Citizen</p>
                    <p className="text-xs opacity-80">Request SOS help</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setValue('accountType', 'VOLUNTEER')}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl border p-3 text-left transition-colors',
                    accountType === 'VOLUNTEER'
                      ? 'border-emergency bg-emergency-soft text-emergency-dark'
                      : 'border-slate-200 bg-white text-ink-secondary hover:bg-surface-secondary',
                  )}
                >
                  <Shield className="h-5 w-5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold">Volunteer</p>
                    <p className="text-xs opacity-80">Respond & assist</p>
                  </div>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-fullname">Full Name</Label>
              <Input
                id="reg-fullname"
                placeholder="Priya Patel"
                autoComplete="name"
                {...register('fullName')}
              />
              {errors.fullName && (
                <p className="text-xs font-medium text-priority-critical">
                  {errors.fullName.message}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="reg-email">Email</Label>
                <Input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  placeholder="priya@example.com"
                  {...register('email')}
                />
                {errors.email && (
                  <p className="text-xs font-medium text-priority-critical">
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reg-phone">Phone (Optional)</Label>
                <Input
                  id="reg-phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+91 9876543210"
                  {...register('phone')}
                />
                {errors.phone && (
                  <p className="text-xs font-medium text-priority-critical">
                    {errors.phone.message}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-password">Password</Label>
              <Input
                id="reg-password"
                type="password"
                autoComplete="new-password"
                placeholder="Min 8 chars, upper, lower, and number"
                {...register('password')}
              />
              {errors.password && (
                <p className="text-xs font-medium text-priority-critical">
                  {errors.password.message}
                </p>
              )}
            </div>

            <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
              {isSubmitting ? 'Creating Account...' : 'Create ResQNet Account'}
            </Button>

            <p className="text-center text-sm text-ink-secondary">
              Already registered?{' '}
              <Link to="/login" className="font-semibold text-emergency hover:underline">
                Sign in
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
