import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AuthSessionResponseDto } from '@resqnet/shared-types';
import { LoginInput, loginSchema } from '@resqnet/validation';
import { ShieldAlert } from 'lucide-react-native';
import { MobileApiError, mobileApiRequest } from '@/lib/mobile-api';
import { saveRefreshToken } from '@/lib/secure-storage';
import { useMobileAuthStore } from '@/stores/mobile-auth.store';

export default function MobileLoginScreen() {
  const router = useRouter();
  const setSession = useMobileAuthStore((s) => s.setSession);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      const session = await mobileApiRequest<AuthSessionResponseDto>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
        skipAuthRefresh: true,
      });
      if (session.refreshToken) {
        await saveRefreshToken(session.refreshToken);
      }
      setSession(session.user, session.accessToken);
      router.replace('/(tabs)');
    } catch (err) {
      setServerError(
        err instanceof MobileApiError ? err.message : 'Unable to sign in.',
      );
    }
  };

  return (
    <ScrollView
      className="flex-1 bg-surface-secondary"
      contentContainerStyle={{ padding: 20, gap: 16 }}
    >
      <View className="items-center py-4">
        <View className="h-14 w-14 items-center justify-center rounded-2xl bg-emergency">
          <ShieldAlert color="#FFFFFF" size={28} />
        </View>
        <Text className="mt-3 text-2xl font-extrabold text-ink-primary">ResQNet</Text>
        <Text className="text-xs text-ink-secondary">
          Emergency Response Authentication
        </Text>
      </View>

      <View className="rounded-2xl border border-slate-200 bg-white p-5 gap-4">
        {serverError && (
          <View className="rounded-xl border border-red-200 bg-emergency-soft p-3">
            <Text className="text-xs font-semibold text-emergency-dark">
              {serverError}
            </Text>
          </View>
        )}

        <View className="gap-1.5">
          <Text className="text-xs font-semibold text-ink-primary">Email</Text>
          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, value } }) => (
              <TextInput
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="you@example.com"
                value={value}
                onChangeText={onChange}
                className="h-12 rounded-xl border border-slate-300 px-3.5 text-sm text-ink-primary"
              />
            )}
          />
          {errors.email && (
            <Text className="text-xs text-priority-critical">{errors.email.message}</Text>
          )}
        </View>

        <View className="gap-1.5">
          <Text className="text-xs font-semibold text-ink-primary">Password</Text>
          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, value } }) => (
              <TextInput
                secureTextEntry
                placeholder="Enter password"
                value={value}
                onChangeText={onChange}
                className="h-12 rounded-xl border border-slate-300 px-3.5 text-sm text-ink-primary"
              />
            )}
          />
          {errors.password && (
            <Text className="text-xs text-priority-critical">
              {errors.password.message}
            </Text>
          )}
        </View>

        <Pressable
          onPress={() => {
            void handleSubmit(onSubmit)();
          }}
          disabled={isSubmitting}
          className="h-12 items-center justify-center rounded-xl bg-emergency"
        >
          <Text className="text-sm font-bold text-white">
            {isSubmitting ? 'Signing In...' : 'Sign In'}
          </Text>
        </Pressable>

        <Link href="/register" asChild>
          <Pressable className="items-center py-2">
            <Text className="text-xs font-semibold text-emergency">
              Create a Citizen or Volunteer Account
            </Text>
          </Pressable>
        </Link>
      </View>
    </ScrollView>
  );
}
