import { create } from 'zustand';
import { AuthUserDto } from '@resqnet/shared-types';

interface AuthState {
  user: AuthUserDto | null;
  accessToken: string | null;
  isInitialized: boolean;
  setSession: (user: AuthUserDto, accessToken: string) => void;
  setUser: (user: AuthUserDto) => void;
  clearSession: () => void;
  setInitialized: (initialized: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  isInitialized: false,
  setSession: (user, accessToken) =>
    set({ user, accessToken, isInitialized: true }),
  setUser: (user) => set({ user }),
  clearSession: () =>
    set({ user: null, accessToken: null, isInitialized: true }),
  setInitialized: (isInitialized) => set({ isInitialized }),
}));
