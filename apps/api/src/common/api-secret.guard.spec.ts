import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { API_SECRET_HEADER, ApiSecretGuard } from './api-secret.guard';

function mockContext(req: {
  method?: string;
  path?: string;
  headers?: Record<string, string>;
  query?: Record<string, string>;
}): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        method: req.method ?? 'GET',
        path: req.path ?? '/applications',
        headers: req.headers ?? {},
        query: req.query ?? {},
      }),
    }),
  } as unknown as ExecutionContext;
}

describe('ApiSecretGuard', () => {
  const originalSecret = process.env.JOBCOPILOT_API_SECRET;
  const guard = new ApiSecretGuard();

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.JOBCOPILOT_API_SECRET;
    } else {
      process.env.JOBCOPILOT_API_SECRET = originalSecret;
    }
  });

  it('rejects requests when JOBCOPILOT_API_SECRET is not configured', () => {
    delete process.env.JOBCOPILOT_API_SECRET;
    expect(() => guard.canActivate(mockContext({}))).toThrow(
      UnauthorizedException,
    );
  });

  it('allows requests with matching x-jobcopilot-secret header', () => {
    process.env.JOBCOPILOT_API_SECRET = 'top-secret-123';
    expect(
      guard.canActivate(
        mockContext({
          headers: { [API_SECRET_HEADER]: 'top-secret-123' },
        }),
      ),
    ).toBe(true);
  });

  it('rejects requests with missing or wrong secret header', () => {
    process.env.JOBCOPILOT_API_SECRET = 'top-secret-123';
    expect(() =>
      guard.canActivate(
        mockContext({
          headers: { [API_SECRET_HEADER]: 'wrong-secret' },
        }),
      ),
    ).toThrow(UnauthorizedException);
  });

  it('allows OPTIONS preflight requests', () => {
    process.env.JOBCOPILOT_API_SECRET = 'top-secret-123';
    expect(guard.canActivate(mockContext({ method: 'OPTIONS' }))).toBe(true);
  });

  it('rejects query secret even on SSE events route', () => {
    process.env.JOBCOPILOT_API_SECRET = 'top-secret-123';
    expect(() =>
      guard.canActivate(
        mockContext({
          method: 'GET',
          path: '/apply-sessions/session-1/events',
          query: { secret: 'top-secret-123' },
        }),
      ),
    ).toThrow(UnauthorizedException);

    expect(() =>
      guard.canActivate(
        mockContext({
          method: 'GET',
          path: '/applications',
          query: { secret: 'top-secret-123' },
        }),
      ),
    ).toThrow(UnauthorizedException);
  });
});
