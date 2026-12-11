import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AuthSessionResponseDto } from '@resqnet/shared-types';
import { RegisterFormInput, RegisterInput, registerSchema } from '@resqnet/validation';
import { MobileApiError, mobileApiRequest } from '@/lib/mobile-api';
import { saveRefreshToken } from '@/lib/secure-storage';
import { useMobileAuthStore } from '@/stores/mobile-auth.store';

export default function MobileRegisterScreen() {
  const router = useRouter();
  const setSession = useMobileAuthStore((s) => s.setSession);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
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
      const session = await mobileApiRequest<AuthSessionResponseDto>('/auth/register', {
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
        err instanceof MobileApiError ? err.message : 'Registration failed.',
      );
    }
  };

  return (
    <ScrollView
      className="flex-1 bg-surface-secondary"
      contentContainerStyle={{ padding: 20, gap: 16 }}
    >
      <View className="rounded-2xl border border-slate-200 bg-white p-5 gap-4">
        {serverError && (
          <View className="rounded-xl border border-red-200 bg-emergency-soft p-3">
            <Text className="text-xs font-semibold text-emergency-dark">
              {serverError}
            </Text>
          </View>
        )}

        <View className="flex-row gap-2.5">
          {(['CITIZEN', 'VOLUNTEER'] as const).map((type) => (
            <Pressable
              key={type}
              onPress={() => setValue('accountType', type)}
              className={`flex-1 items-center rounded-xl border py-3 ${
                accountType === type
                  ? 'border-emergency bg-emergency-soft'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <Text
                className={`text-xs font-bold ${
                  accountType === type ? 'text-emergency-dark' : 'text-ink-primary'
                }`}
              >
                {type}
              </Text>
            </Pressable>
          ))}
        </View>

        <View className="gap-1">
          <Text className="text-xs font-semibold text-ink-primary">Full Name</Text>
          <Controller
            control={control}
            name="fullName"
            render={({ field: { onChange, value } }) => (
              <TextInput
                placeholder="Priya Patel"
                value={value}
                onChangeText={onChange}
                className="h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            )}
          />
          {errors.fullName && (
            <Text className="text-xs text-priority-critical">{errors.fullName.message}</Text>
          )}
        </View>

        <View className="gap-1">
          <Text className="text-xs font-semibold text-ink-primary">Email</Text>
          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, value } }) => (
              <TextInput
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="priya@example.com"
                value={value}
                onChangeText={onChange}
                className="h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            )}
          />
          {errors.email && (
            <Text className="text-xs text-priority-critical">{errors.email.message}</Text>
          )}
        </View>

        <View className="gap-1">
          <Text className="text-xs font-semibold text-ink-primary">Password</Text>
          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, value } }) => (
              <TextInput
                secureTextEntry
                placeholder="Min 8 chars, upper, lower, number"
                value={value}
                onChangeText={onChange}
                className="h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            )}
          />
          {errors.password && (
            <Text className="text-xs text-priority-critical">{errors.password.message}</Text>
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
            {isSubmitting ? 'Creating Account...' : 'Create Account'}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
