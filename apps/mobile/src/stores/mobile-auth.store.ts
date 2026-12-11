import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { AuthUserDto } from '@resqnet/shared-types';

interface MobileAuthState {
  user: AuthUserDto | null;
  accessToken: string | null;
  isInitialized: boolean;
  setSession: (user: AuthUserDto, accessToken: string) => void;
  setUser: (user: AuthUserDto) => void;
  clearSession: () => void;
  setInitialized: (initialized: boolean) => void;
}

export const useMobileAuthStore = create<MobileAuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      isInitialized: false,
      setSession: (user, accessToken) =>
        set({ user, accessToken, isInitialized: true }),
      setUser: (user) => set({ user }),
      clearSession: () =>
        set({ user: null, accessToken: null, isInitialized: true }),
      setInitialized: (isInitialized) => set({ isInitialized }),
    }),
    {
      name: 'resqnet_mobile_auth_cache_v1',
      storage: createJSONStorage(() => AsyncStorage),
      // Persist cached user metadata for offline resilience; never persist accessToken in AsyncStorage
      partialize: (state) => ({ user: state.user }),
    },
  ),
);
