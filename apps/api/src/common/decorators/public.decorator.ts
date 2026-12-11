import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'resqnet:is_public';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const IS_OPTIONAL_AUTH_KEY = 'resqnet:is_optional_auth';
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL_AUTH_KEY, true);
