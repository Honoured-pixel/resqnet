import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AuthSessionResponseDto } from '@resqnet/shared-types';
import { LoginInput, loginSchema } from '@resqnet/validation';
import { EMERGENCY_DISCLAIMER } from '@resqnet/ui';
import { AlertTriangle, Lock, Mail } from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';
import { ResqnetLogo } from '@/components/layout/ResqnetLogo';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const setSession = useAuthStore((s) => s.setSession);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/';

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      const session = await apiRequest<AuthSessionResponseDto>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
        skipAuthRefresh: true,
      });
      setSession(session.user, session.accessToken);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setServerError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to sign in. Please verify your connection and try again.',
      );
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col gap-5 py-6">
      <div className="flex justify-center">
        <ResqnetLogo />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Sign in to ResQNet</CardTitle>
          <CardDescription>
            Access citizen SOS tracking, volunteer dispatch, or coordinator operations.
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

            <div className="space-y-1.5">
              <Label htmlFor="login-email">Email Address</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-ink-secondary" />
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  className="pl-10"
                  {...register('email')}
                />
              </div>
              {errors.email && (
                <p className="text-xs font-medium text-priority-critical">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="login-password">Password</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-ink-secondary" />
                <Input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className="pl-10"
                  {...register('password')}
                />
              </div>
              {errors.password && (
                <p className="text-xs font-medium text-priority-critical">
                  {errors.password.message}
                </p>
              )}
            </div>

            <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
              {isSubmitting ? 'Signing In...' : 'Sign In'}
            </Button>

            <p className="text-center text-sm text-ink-secondary">
              New to ResQNet?{' '}
              <Link to="/register" className="font-semibold text-emergency hover:underline">
                Create an account
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>

      <Alert variant="info" className="text-xs text-ink-secondary">
        {EMERGENCY_DISCLAIMER}
      </Alert>
    </div>
  );
}
