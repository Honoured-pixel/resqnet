import {
  ApiErrorResponse,
  ApiSuccessResponse,
  AuthSessionResponseDto,
} from '@resqnet/shared-types';
import { useMobileAuthStore } from '@/stores/mobile-auth.store';
import { mobileEnv } from './env';
import {
  clearRefreshToken,
  getRefreshToken,
  saveRefreshToken,
} from './secure-storage';

export class MobileApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'MobileApiError';
    this.code = code;
    this.status = status;
  }
}

let refreshFlight: Promise<string | null> | null = null;

export async function refreshMobileSession(): Promise<string | null> {
  if (refreshFlight) return refreshFlight;

  refreshFlight = (async () => {
    try {
      const storedRefresh = await getRefreshToken();
      if (!storedRefresh) {
        useMobileAuthStore.getState().clearSession();
        return null;
      }

      const response = await fetch(`${mobileEnv.apiBaseUrl}/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Type': 'mobile',
        },
        body: JSON.stringify({ refreshToken: storedRefresh }),
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          await clearRefreshToken();
          useMobileAuthStore.getState().clearSession();
        }
        return null;
      }

      const json = (await response.json()) as ApiSuccessResponse<AuthSessionResponseDto>;
      if (json.data.refreshToken) {
        await saveRefreshToken(json.data.refreshToken);
      }
      useMobileAuthStore.getState().setSession(json.data.user, json.data.accessToken);
      return json.data.accessToken;
    } catch {
      // Network offline: preserve cached user profile while marking session initialized
      useMobileAuthStore.getState().setInitialized(true);
      return null;
    } finally {
      refreshFlight = null;
    }
  })();

  return refreshFlight;
}

export async function bootstrapMobileSession(): Promise<void> {
  try {
    await refreshMobileSession();
  } finally {
    useMobileAuthStore.getState().setInitialized(true);
  }
}

export async function mobileApiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {},
): Promise<T> {
  const { skipAuthRefresh, headers, ...rest } = options;
  const token = useMobileAuthStore.getState().accessToken;

  const mergedHeaders = new Headers(headers);
  mergedHeaders.set('X-Client-Type', 'mobile');
  if (!mergedHeaders.has('Content-Type') && rest.body && !(rest.body instanceof FormData)) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${mobileEnv.apiBaseUrl}${path}`, {
    ...rest,
    headers: mergedHeaders,
  });

  if (response.status === 401 && !skipAuthRefresh) {
    const newToken = await refreshMobileSession();
    if (newToken) {
      const retryHeaders = new Headers(mergedHeaders);
      retryHeaders.set('Authorization', `Bearer ${newToken}`);
      const retry = await fetch(`${mobileEnv.apiBaseUrl}${path}`, {
        ...rest,
        headers: retryHeaders,
      });
      return unwrapMobileResponse<T>(retry);
    }
  }

  return unwrapMobileResponse<T>(response);
}

async function unwrapMobileResponse<T>(response: Response): Promise<T> {
  const json = (await response.json().catch(() => null)) as
    | ApiSuccessResponse<T>
    | ApiErrorResponse
    | null;

  if (!response.ok || !json || json.success === false) {
    const err = json && 'error' in json ? json.error : undefined;
    throw new MobileApiError(
      err?.message ?? `Request failed (${response.status})`,
      err?.code ?? 'HTTP_ERROR',
      response.status,
    );
  }

  return json.data;
}
