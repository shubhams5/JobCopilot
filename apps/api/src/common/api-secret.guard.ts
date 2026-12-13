import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { Request } from 'express';

export const API_SECRET_HEADER = 'x-jobcopilot-secret';

function safeEquals(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}

@Injectable()
export class ApiSecretGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (request.method === 'OPTIONS') {
      return true;
    }

    const expected = process.env.JOBCOPILOT_API_SECRET?.trim();
    if (!expected) {
      throw new UnauthorizedException(
        'JOBCOPILOT_API_SECRET is not configured on the API',
      );
    }

    const headerValue = request.headers[API_SECRET_HEADER];
    const providedHeader = Array.isArray(headerValue)
      ? (headerValue[0] ?? '').trim()
      : (headerValue ?? '').trim();

    if (providedHeader && safeEquals(providedHeader, expected)) {
      return true;
    }

    // EventSource cannot send custom headers; allow query secret only for SSE events stream.
    const isSseEventsRoute =
      request.method === 'GET' &&
      /^\/apply-sessions\/[^/]+\/events$/.test(request.path);
    if (isSseEventsRoute) {
      const querySecret =
        typeof request.query?.secret === 'string'
          ? request.query.secret.trim()
          : '';
      if (querySecret && safeEquals(querySecret, expected)) {
        return true;
      }
    }

    throw new UnauthorizedException('Invalid or missing API secret header');
  }
}
