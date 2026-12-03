import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Response } from 'express';
import type {
  AccessTokenIdentityPayload,
  TelegramAccessTokenIdentity,
} from './types/access-token-identity.types';
import { createAuthConfig } from './auth-config.module';
import type { AuthConfig } from './auth-config.module';
import { AuthenticationService } from './authentication.service';

const ACCESS_SECRET = 'test-access-secret-at-least-32-chars!!';
const REFRESH_SECRET = 'test-refresh-secret-at-least-32-chars!!';

function testAuthConfig(overrides: Record<string, string> = {}): AuthConfig {
  return createAuthConfig(
    new ConfigService({
      JWT_SECRET: ACCESS_SECRET,
      JWT_REFRESH_SECRET: REFRESH_SECRET,
      JWT_ACCESS_EXPIRES_IN_SEC: '',
      JWT_REFRESH_EXPIRES_IN_SEC: '',
      ACCESS_TOKEN_COOKIE_NAME: '',
      ACCESS_TOKEN_COOKIE_SECURE: '',
      ACCESS_TOKEN_COOKIE_SAMESITE: '',
      ACCESS_TOKEN_COOKIE_DOMAIN: '',
      REFRESH_TOKEN_COOKIE_NAME: '',
      REFRESH_TOKEN_COOKIE_SECURE: '',
      REFRESH_TOKEN_COOKIE_SAMESITE: '',
      REFRESH_TOKEN_COOKIE_DOMAIN: '',
      NODE_ENV: 'dev',
      ...overrides,
    }),
  );
}

function telegramIdentity(
  overrides: Partial<TelegramAccessTokenIdentity> = {},
): TelegramAccessTokenIdentity {
  return {
    kind: 'telegram',
    userId: '66a000000000000000000000042',
    telegramUserId: 4242,
    snapshot: { firstName: 'Ada', isBot: false },
    ...overrides,
  };
}

function refreshTelegramIdentity(): AccessTokenIdentityPayload {
  return {
    kind: 'telegram',
    userId: '66a000000000000000000009001',
    telegramUserId: 9001,
    snapshot: { firstName: 'Ryu', isBot: false },
  };
}

describe('AuthenticationService', () => {
  let jwtService: JwtService;
  let config: AuthConfig;
  let sut: AuthenticationService;

  beforeEach(() => {
    config = testAuthConfig({
      JWT_ACCESS_EXPIRES_IN_SEC: '3600',
      JWT_REFRESH_EXPIRES_IN_SEC: '86400',
    });
    jwtService = new JwtService({
      secret: ACCESS_SECRET,
      signOptions: { expiresIn: 3_600, algorithm: 'HS256' },
    });
    sut = new AuthenticationService(jwtService, config);
  });

  describe('JWT expires', () => {
    it('should return default access TTL when unset', () => {
      const service = new AuthenticationService(jwtService, testAuthConfig());

      expect(service.getAccessExpiresInSeconds()).toBe(3_600);
    });

    it('should return configured access TTL', () => {
      const service = new AuthenticationService(
        jwtService,
        testAuthConfig({ JWT_ACCESS_EXPIRES_IN_SEC: '7200' }),
      );

      expect(service.getAccessExpiresInSeconds()).toBe(7_200);
    });

    it('should return default refresh TTL when unset', () => {
      const service = new AuthenticationService(jwtService, testAuthConfig());

      expect(service.getRefreshExpiresInSeconds()).toBe(2_592_000);
    });

    it('should return configured refresh TTL', () => {
      const service = new AuthenticationService(
        jwtService,
        testAuthConfig({ JWT_REFRESH_EXPIRES_IN_SEC: '86400' }),
      );

      expect(service.getRefreshExpiresInSeconds()).toBe(86_400);
    });
  });

  describe('access JWT', () => {
    it('should return configured access TTL from getAccessExpiresInSeconds', () => {
      expect(sut.getAccessExpiresInSeconds()).toBe(3_600);
    });

    it('should return the identity when authenticating a signed access token', async () => {
      const identity = telegramIdentity();
      const token = await sut.signAccessToken(identity);
      const authenticated = await sut.authenticateAccessToken(token);
      expect(authenticated).toEqual(identity);
    });

    it('should reject the token when it is signed with a different secret', async () => {
      const otherSecret = 'other-access-secret-at-least-32-chars-x!!';
      const otherConfig = testAuthConfig({
        JWT_SECRET: otherSecret,
        JWT_ACCESS_EXPIRES_IN_SEC: '3600',
      });
      const otherJwt = new JwtService({
        secret: otherSecret,
        signOptions: { expiresIn: 3_600, algorithm: 'HS256' },
      });
      const otherSut = new AuthenticationService(otherJwt, otherConfig);
      const token = await otherSut.signAccessToken(telegramIdentity());
      return expect(sut.authenticateAccessToken(token)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('should reject the token when its type is not access', () => {
      const mockJwt = {
        signAsync: vi.fn(),
        verifyAsync: vi.fn().mockResolvedValue({
          typ: 'refresh',
          sub: 'telegram:4242',
          identity: telegramIdentity(),
        }),
      } as unknown as JwtService;
      const service = new AuthenticationService(mockJwt, config);
      return expect(
        service.authenticateAccessToken('x'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('should reject the token when its subject is tampered with', () => {
      const mockJwt = {
        signAsync: vi.fn(),
        verifyAsync: vi.fn().mockResolvedValue({
          typ: 'access',
          sub: 'telegram:99999',
          identity: telegramIdentity(),
        }),
      } as unknown as JwtService;
      const service = new AuthenticationService(mockJwt, config);
      return expect(
        service.authenticateAccessToken('x'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('should reject the token when its identity is missing or not an object', () => {
      const mockJwt = {
        signAsync: vi.fn(),
        verifyAsync: vi.fn().mockResolvedValue({
          typ: 'access',
          sub: 'telegram:1',
          identity: null,
        }),
      } as unknown as JwtService;
      const service = new AuthenticationService(mockJwt, config);
      return expect(
        service.authenticateAccessToken('x'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('should reject an access identity without internal userId', () => {
      const mockJwt = {
        signAsync: vi.fn(),
        verifyAsync: vi.fn().mockResolvedValue({
          typ: 'access',
          sub: 'telegram:4242',
          identity: {
            kind: 'telegram',
            telegramUserId: 4242,
            snapshot: { firstName: 'Ada', isBot: false },
          },
        }),
      } as unknown as JwtService;
      const service = new AuthenticationService(mockJwt, config);

      return expect(service.authenticateAccessToken('x')).rejects.toMatchObject(
        {
          message: 'Invalid access token payload',
        },
      );
    });

    it('should reject subject derivation when the identity kind is unsupported', () => {
      const mockJwt = {
        signAsync: vi.fn(),
        verifyAsync: vi.fn().mockResolvedValue({
          typ: 'access',
          sub: 'x',
          identity: { kind: 'oauth' },
        }),
      } as unknown as JwtService;
      const service = new AuthenticationService(mockJwt, config);
      return expect(
        service.authenticateAccessToken('x'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('should reject authentication when token verification fails', () => {
      const mockJwt = {
        signAsync: vi.fn(),
        verifyAsync: vi.fn().mockRejectedValue(new Error('bad sig')),
      } as unknown as JwtService;
      const service = new AuthenticationService(mockJwt, config);
      return expect(
        service.authenticateAccessToken('x'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('refresh JWT', () => {
    beforeEach(() => {
      jwtService = new JwtService({
        secret: REFRESH_SECRET,
        signOptions: { expiresIn: 86_400, algorithm: 'HS256' },
      });
      sut = new AuthenticationService(jwtService, config);
    });

    it('should return configured refresh TTL from getRefreshExpiresInSeconds', () => {
      expect(sut.getRefreshExpiresInSeconds()).toBe(86_400);
    });

    it('should return the identity when authenticating a signed refresh token', async () => {
      const identity = refreshTelegramIdentity();
      const token = await sut.signRefreshToken(identity);
      const out = await sut.authenticateRefreshToken(token);
      expect(out).toEqual(identity);
    });

    it('should reject the refresh token when it is signed with a non-refresh secret', async () => {
      const wrongSecret = 'wrong-signing-secret-not-jwt-refresh-32chars!!';
      const wrongSigner = new JwtService({
        secret: wrongSecret,
        signOptions: { expiresIn: 86_400, algorithm: 'HS256' },
      });
      const identity = refreshTelegramIdentity();
      const sub = 'telegram:9001';
      const token = await wrongSigner.signAsync(
        { typ: 'refresh', sub, identity },
        {
          secret: wrongSecret,
          expiresIn: 86_400,
          algorithm: 'HS256',
        },
      );
      return expect(sut.authenticateRefreshToken(token)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('should reject the token when its type is not refresh', () => {
      const mockJwt = {
        signAsync: vi.fn(),
        verifyAsync: vi.fn().mockResolvedValue({
          typ: 'access',
          sub: 'telegram:9001',
          identity: refreshTelegramIdentity(),
        }),
      } as unknown as JwtService;
      const service = new AuthenticationService(mockJwt, config);
      return expect(
        service.authenticateRefreshToken('x'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('should reject the refresh token when its subject is tampered with', () => {
      const mockJwt = {
        signAsync: vi.fn(),
        verifyAsync: vi.fn().mockResolvedValue({
          typ: 'refresh',
          sub: 'telegram:1',
          identity: refreshTelegramIdentity(),
        }),
      } as unknown as JwtService;
      const service = new AuthenticationService(mockJwt, config);
      return expect(
        service.authenticateRefreshToken('x'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('should reject the refresh identity when its kind is unsupported', () => {
      const mockJwt = {
        signAsync: vi.fn(),
        verifyAsync: vi.fn().mockResolvedValue({
          typ: 'refresh',
          sub: 'x',
          identity: { kind: 'oauth' },
        }),
      } as unknown as JwtService;
      const service = new AuthenticationService(mockJwt, config);
      return expect(
        service.authenticateRefreshToken('x'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('should reject a refresh identity without internal userId', () => {
      const mockJwt = {
        signAsync: vi.fn(),
        verifyAsync: vi.fn().mockResolvedValue({
          typ: 'refresh',
          sub: 'telegram:9001',
          identity: {
            kind: 'telegram',
            telegramUserId: 9001,
            snapshot: { firstName: 'Ryu', isBot: false },
          },
        }),
      } as unknown as JwtService;
      const service = new AuthenticationService(mockJwt, config);

      return expect(
        service.authenticateRefreshToken('x'),
      ).rejects.toMatchObject({
        message: 'Invalid refresh token payload',
      });
    });
  });

  describe('auth cookies', () => {
    beforeEach(() => {
      sut = new AuthenticationService(jwtService, testAuthConfig());
    });

    it('should use gt_access when the access cookie name is absent', () => {
      expect(sut.getAccessCookieName()).toBe('gt_access');
    });

    it('should use gt_refresh when the refresh cookie name is absent', () => {
      expect(sut.getRefreshCookieName()).toBe('gt_refresh');
    });

    it('should trim custom cookie names when they are configured', () => {
      const service = new AuthenticationService(
        jwtService,
        testAuthConfig({
          ACCESS_TOKEN_COOKIE_NAME: '  my_access  ',
          REFRESH_TOKEN_COOKIE_NAME: 'my_refresh',
        }),
      );
      expect(service.getAccessCookieName()).toBe('my_access');
      expect(service.getRefreshCookieName()).toBe('my_refresh');
    });

    it('should convert expiration seconds to cookie maxAge milliseconds when setting an access token cookie', () => {
      const service = new AuthenticationService(
        jwtService,
        testAuthConfig({ NODE_ENV: 'dev' }),
      );
      const res = { cookie: vi.fn() } as unknown as Response;
      service.setAccessTokenCookie(res, 'tok', 120);
      expect(res.cookie).toHaveBeenCalledWith(
        'gt_access',
        'tok',
        expect.objectContaining({
          httpOnly: true,
          maxAge: 120_000,
          path: '/',
        }),
      );
    });

    it('should set maxAge to zero when clearing the access token cookie', () => {
      const res = { cookie: vi.fn() } as unknown as Response;
      sut.clearAccessTokenCookie(res);
      expect(res.cookie).toHaveBeenCalledWith(
        'gt_access',
        '',
        expect.objectContaining({ maxAge: 0, httpOnly: true }),
      );
    });

    it('should clear both cookies when clearing all authentication cookies', () => {
      const res = { cookie: vi.fn() } as unknown as Response;
      sut.clearAllAuthCookies(res);
      expect(res.cookie).toHaveBeenCalledTimes(2);
    });
  });
});
