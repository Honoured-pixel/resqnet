import {
  ApiErrorResponse,
  ApiSuccessResponse,
  AuthSessionResponseDto,
} from '@resqnet/shared-types';
import { useAuthStore } from '@/stores/auth.store';
import { webEnv } from './env';

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: Array<{ field?: string; code?: string; message: string }>;

  constructor(
    message: string,
    code: string,
    status: number,
    details?: Array<{ field?: string; code?: string; message: string }>,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

let refreshPromise: Promise<string | null> | null = null;

async function attemptSilentRefresh(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${webEnv.apiBaseUrl}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      if (!response.ok) {
        useAuthStore.getState().clearSession();
        return null;
      }

      const json = (await response.json()) as ApiSuccessResponse<AuthSessionResponseDto>;
      useAuthStore.getState().setSession(json.data.user, json.data.accessToken);
      return json.data.accessToken;
    } catch {
      useAuthStore.getState().clearSession();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function bootstrapSession(): Promise<void> {
  try {
    await attemptSilentRefresh();
  } finally {
    useAuthStore.getState().setInitialized(true);
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {},
): Promise<T> {
  const { skipAuthRefresh, headers, ...rest } = options;
  const accessToken = useAuthStore.getState().accessToken;

  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has('Content-Type') && rest.body) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    mergedHeaders.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await fetch(`${webEnv.apiBaseUrl}${path}`, {
    ...rest,
    headers: mergedHeaders,
    credentials: 'include',
  });

  if (response.status === 401 && !skipAuthRefresh) {
    const newToken = await attemptSilentRefresh();
    if (newToken) {
      mergedHeaders.set('Authorization', `Bearer ${newToken}`);
      const retry = await fetch(`${webEnv.apiBaseUrl}${path}`, {
        ...rest,
        headers: mergedHeaders,
        credentials: 'include',
      });
      return parseResponse<T>(retry);
    }
  }

  return parseResponse<T>(response);
}

async function parseResponse<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as
    | ApiSuccessResponse<T>
    | ApiErrorResponse
    | null;

  if (!response.ok || !body || body.success === false) {
    const err = body && 'error' in body ? body.error : undefined;
    throw new ApiClientError(
      err?.message ?? `Request failed with status ${response.status}`,
      err?.code ?? 'HTTP_ERROR',
      response.status,
      err?.details,
    );
  }

  return body.data;
}
