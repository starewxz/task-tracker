import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { PrismaService } from '../prisma/prisma.service';

const NOW = new Date('2026-01-01T00:00:00.000Z');

const baseUser = {
  id: 'user-1',
  email: 'jane@example.com',
  name: 'Jane Doe',
  passwordHash: 'hashed-password',
  createdAt: NOW,
  updatedAt: NOW,
};

function createPrismaMock() {
  return {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    refreshToken: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
  };
}

function createConfigMock() {
  const values: Record<string, string> = {
    'jwt.accessSecret': 'access-secret',
    'jwt.accessExpiresIn': '15m',
    'jwt.refreshSecret': 'refresh-secret',
    'jwt.refreshExpiresIn': '7d',
  };
  return { get: jest.fn((key: string) => values[key]) };
}

describe('AuthService', () => {
  let authService: AuthService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let jwtService: { sign: jest.Mock; verifyAsync: jest.Mock; decode: jest.Mock };
  let passwordService: { hash: jest.Mock; verify: jest.Mock };

  beforeEach(async () => {
    prisma = createPrismaMock();
    jwtService = {
      sign: jest.fn().mockReturnValue('signed-token'),
      verifyAsync: jest.fn(),
      decode: jest.fn().mockReturnValue({ exp: Math.floor(NOW.getTime() / 1000) + 3600 }),
    };
    passwordService = {
      hash: jest.fn().mockResolvedValue('hashed-password'),
      verify: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwtService },
        { provide: ConfigService, useValue: createConfigMock() },
        { provide: PasswordService, useValue: passwordService },
      ],
    }).compile();

    authService = module.get(AuthService);
  });

  describe('register', () => {
    it('creates a user with a hashed password and returns safe fields only', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue(baseUser);
      prisma.refreshToken.create.mockResolvedValue({});

      const result = await authService.register({
        email: 'Jane@Example.com',
        name: 'Jane Doe',
        password: 'StrongPassword123!',
      });

      expect(passwordService.hash).toHaveBeenCalledWith('StrongPassword123!');
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: { email: 'jane@example.com', name: 'Jane Doe', passwordHash: 'hashed-password' },
      });
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(result.accessToken).toBe('signed-token');
      expect(result.refreshToken).toBe('signed-token');
    });

    it('rejects a duplicate email with 409 Conflict', async () => {
      prisma.user.findUnique.mockResolvedValue(baseUser);

      await expect(
        authService.register({
          email: baseUser.email,
          name: 'Jane',
          password: 'StrongPassword123!',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    it('issues tokens on successful login', async () => {
      prisma.user.findUnique.mockResolvedValue(baseUser);
      passwordService.verify.mockResolvedValue(true);
      prisma.refreshToken.create.mockResolvedValue({});

      const result = await authService.login({
        email: baseUser.email,
        password: 'correct-password',
      });

      expect(passwordService.verify).toHaveBeenCalledWith(
        baseUser.passwordHash,
        'correct-password',
      );
      expect(result.user.email).toBe(baseUser.email);
      expect(result.accessToken).toBe('signed-token');
    });

    it('rejects an unknown email with a generic error', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      passwordService.hash.mockResolvedValue('dummy-hash');
      passwordService.verify.mockResolvedValue(false);

      await expect(
        authService.login({ email: 'nobody@example.com', password: 'whatever' }),
      ).rejects.toMatchObject({ message: 'Invalid credentials', status: 401 });
    });

    it('rejects a wrong password with the same generic error as an unknown email', async () => {
      prisma.user.findUnique.mockResolvedValue(baseUser);
      passwordService.verify.mockResolvedValue(false);

      await expect(
        authService.login({ email: baseUser.email, password: 'wrong-password' }),
      ).rejects.toMatchObject({ message: 'Invalid credentials', status: 401 });
      expect(passwordService.verify).toHaveBeenCalledWith(baseUser.passwordHash, 'wrong-password');
    });

    it('still runs a hash verification when the user does not exist (timing-safety)', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      passwordService.verify.mockResolvedValue(false);

      await expect(
        authService.login({ email: 'nobody@example.com', password: 'x' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(passwordService.verify).toHaveBeenCalledTimes(1);
    });
  });

  describe('refresh', () => {
    const storedToken = {
      id: 'rt-1',
      userId: baseUser.id,
      tokenHash: expect.any(String) as unknown as string,
      expiresAt: new Date(Date.now() + 86_400_000),
      createdAt: NOW,
      revokedAt: null as Date | null,
    };

    it('rotates the token via an atomic claim: revokes the old row and issues a new pair', async () => {
      jwtService.verifyAsync.mockResolvedValue({ sub: baseUser.id });
      prisma.refreshToken.findUnique.mockResolvedValue({ ...storedToken });
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });
      prisma.refreshToken.create.mockResolvedValue({});

      const result = await authService.refresh('some.refresh.jwt');

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 'rt-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) as unknown as Date },
      });
      expect(prisma.refreshToken.create).toHaveBeenCalled();
      expect(result.accessToken).toBe('signed-token');
      expect(result.refreshToken).toBe('signed-token');
    });

    it('rejects when a concurrent request already claimed this token (count: 0), and revokes every session for that user', async () => {
      // Simulates the race: findUnique still sees revokedAt: null (read
      // before the other request's write lands), but the atomic claim's
      // WHERE clause is re-checked at UPDATE time and correctly loses.
      jwtService.verifyAsync.mockResolvedValue({ sub: baseUser.id });
      prisma.refreshToken.findUnique.mockResolvedValue({ ...storedToken, revokedAt: null });
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(authService.refresh('raced.jwt')).rejects.toBeInstanceOf(UnauthorizedException);

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 'rt-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) as unknown as Date },
      });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: baseUser.id, revokedAt: null },
        data: { revokedAt: expect.any(Date) as unknown as Date },
      });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('rejects an expired refresh token (invalid JWT signature/expiry)', async () => {
      jwtService.verifyAsync.mockRejectedValue(new Error('jwt expired'));

      await expect(authService.refresh('expired.jwt')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prisma.refreshToken.findUnique).not.toHaveBeenCalled();
    });

    it('rejects an already-revoked token (claim count: 0) and revokes every session for that user', async () => {
      jwtService.verifyAsync.mockResolvedValue({ sub: baseUser.id });
      prisma.refreshToken.findUnique.mockResolvedValue({ ...storedToken, revokedAt: NOW });
      // The atomic claim's WHERE (id, revokedAt: null) can't match an
      // already-revoked row, so it correctly reports 0 rows affected.
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(authService.refresh('reused.jwt')).rejects.toBeInstanceOf(UnauthorizedException);
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: baseUser.id, revokedAt: null },
        data: { revokedAt: expect.any(Date) as unknown as Date },
      });
    });

    it('rejects a token whose stored row has already expired', async () => {
      jwtService.verifyAsync.mockResolvedValue({ sub: baseUser.id });
      prisma.refreshToken.findUnique.mockResolvedValue({
        ...storedToken,
        expiresAt: new Date(NOW.getTime() - 1000),
      });

      await expect(authService.refresh('expired-row.jwt')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a token with no matching stored row', async () => {
      jwtService.verifyAsync.mockResolvedValue({ sub: baseUser.id });
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(authService.refresh('unknown.jwt')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  describe('logout', () => {
    it('revokes the matching session when a refresh token is provided', async () => {
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      await authService.logout('some.refresh.jwt');

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: expect.any(String) as unknown as string, revokedAt: null },
        data: { revokedAt: expect.any(Date) as unknown as Date },
      });
    });

    it('is a safe no-op when there is no refresh token', async () => {
      await expect(authService.logout(undefined)).resolves.toBeUndefined();
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });
});
