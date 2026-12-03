import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticationService } from '../authentication.service';
import type { AuthorizationService } from '../authorization.service';
import { AccessJwtAuthGuard } from './access-jwt-auth.guard';

type RequestWithCookies = Request & {
  cookies?: Record<string, string | undefined>;
};

function asRequestWithCookies(partial: {
  cookies: Record<string, string | undefined>;
}): RequestWithCookies {
  return partial as unknown as RequestWithCookies;
}

function httpContext(req: RequestWithCookies): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as ExecutionContext;
}

describe('AccessJwtAuthGuard', () => {
  let authenticationService: { getAccessCookieName: ReturnType<typeof vi.fn> };
  let authorizationService: { verifyAccessToken: ReturnType<typeof vi.fn> };
  let guard: AccessJwtAuthGuard;

  beforeEach(() => {
    authenticationService = {
      getAccessCookieName: vi.fn().mockReturnValue('gt_access'),
    };
    authorizationService = { verifyAccessToken: vi.fn() };
    guard = new AccessJwtAuthGuard(
      authenticationService as unknown as AuthenticationService,
      authorizationService as unknown as AuthorizationService,
    );
  });

  it('should return true without verifying a token when the cookie is absent', async () => {
    const req = asRequestWithCookies({ cookies: {} });
    const ok = await guard.canActivate(httpContext(req));
    expect(ok).toBe(true);
    expect(authorizationService.verifyAccessToken).not.toHaveBeenCalled();
    expect(req.user).toBeUndefined();
  });

  it('should return true without verifying a token when the cookie contains only whitespace', async () => {
    const req = asRequestWithCookies({ cookies: { gt_access: '   ' } });
    const ok = await guard.canActivate(httpContext(req));
    expect(ok).toBe(true);
    expect(authorizationService.verifyAccessToken).not.toHaveBeenCalled();
  });

  it('should verify the token and set req.user when the cookie is present', async () => {
    authorizationService.verifyAccessToken.mockResolvedValue({
      identity: {
        kind: 'telegram',
        userId: '66a000000000000000000000001',
        telegramUserId: 1,
        snapshot: { firstName: 'A' },
      },
      userId: '66a000000000000000000000001',
      isAdmin: true,
    });
    const req = asRequestWithCookies({ cookies: { gt_access: 'jwt-here' } });
    const ok = await guard.canActivate(httpContext(req));
    expect(ok).toBe(true);
    expect(authorizationService.verifyAccessToken).toHaveBeenCalledWith(
      'jwt-here',
    );
    expect(req.user).toEqual({
      userId: '66a000000000000000000000001',
      tgUser: expect.objectContaining({ id: 1, first_name: 'A' }),
      isAdmin: true,
    });
  });
});
