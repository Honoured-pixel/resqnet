import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiSuccessResponse } from '@resqnet/shared-types';
import { Request } from 'express';

interface RequestWithId extends Request {
  requestId?: string;
}

@Injectable()
export class ResponseEnvelopeInterceptor<T>
  implements NestInterceptor<T, ApiSuccessResponse<T>>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiSuccessResponse<T>> {
    const req = context.switchToHttp().getRequest<RequestWithId>();
    const requestId = req?.requestId;

    return next.handle().pipe(
      map((payload) => {
        if (payload instanceof StreamableFile) {
          return payload as unknown as ApiSuccessResponse<T>;
        }
        if (
          payload &&
          typeof payload === 'object' &&
          'success' in (payload as Record<string, unknown>)
        ) {
          return payload as unknown as ApiSuccessResponse<T>;
        }

        return {
          success: true,
          data: payload,
          ...(requestId ? { meta: { requestId } } : {}),
          timestamp: new Date().toISOString(),
        };
      }),
    );
  }
}
