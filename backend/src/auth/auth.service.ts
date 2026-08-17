import { randomUUID, createHash } from 'crypto';
import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { toUserResponseDto } from '../users/user.mapper';
import { UserResponseDto } from '../users/dto/user-response.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { PasswordService } from './password.service';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResult extends TokenPair {
  user: UserResponseDto;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

const GENERIC_LOGIN_ERROR = 'Invalid credentials';
const GENERIC_REFRESH_ERROR = 'Invalid or expired refresh token';

@Injectable()
export class AuthService {
  // Lazily computed, valid argon2 hash of an unguessable value, used only to
  // keep login's response time similar whether or not the email exists —
  // this is never a real password's hash.
  private dummyPasswordHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly passwordService: PasswordService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResult> {
    const email = normalizeEmail(dto.email);

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await this.passwordService.hash(dto.password);
    const user = await this.prisma.user.create({
      data: { email, name: dto.name, passwordHash },
    });

    const tokens = await this.issueTokenPair(user.id);
    return { ...tokens, user: toUserResponseDto(user) };
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const email = normalizeEmail(dto.email);
    const user = await this.prisma.user.findUnique({ where: { email } });

    // Always run a hash verification, even when the user doesn't exist, so
    // the response time doesn't leak whether the email is registered.
    const passwordHash = user?.passwordHash ?? (await this.getDummyPasswordHash());
    const passwordMatches = await this.passwordService.verify(passwordHash, dto.password);

    if (!user || !passwordMatches) {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }

    const tokens = await this.issueTokenPair(user.id);
    return { ...tokens, user: toUserResponseDto(user) };
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    const userId = await this.verifyRefreshTokenSignature(refreshToken);
    const tokenHash = hashToken(refreshToken);

    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!stored || stored.userId !== userId) {
      throw new UnauthorizedException(GENERIC_REFRESH_ERROR);
    }

    if (stored.revokedAt) {
      // Reuse of an already-rotated-away token: treat as a stolen-token
      // signal and kill every session for this user, not just this one.
      await this.prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException(GENERIC_REFRESH_ERROR);
    }

    if (stored.expiresAt < new Date()) {
      throw new UnauthorizedException(GENERIC_REFRESH_ERROR);
    }

    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    return this.issueTokenPair(stored.userId);
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) {
      return;
    }
    const tokenHash = hashToken(refreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private getDummyPasswordHash(): Promise<string> {
    this.dummyPasswordHash ??= this.passwordService.hash(randomUUID());
    return this.dummyPasswordHash;
  }

  private async verifyRefreshTokenSignature(refreshToken: string): Promise<string> {
    try {
      const payload = await this.jwtService.verifyAsync<{ sub: string }>(refreshToken, {
        secret: this.configService.get<string>('jwt.refreshSecret'),
      });
      return payload.sub;
    } catch {
      throw new UnauthorizedException(GENERIC_REFRESH_ERROR);
    }
  }

  private async issueTokenPair(userId: string): Promise<TokenPair> {
    const payload = { sub: userId };

    const accessToken = this.jwtService.sign(payload, {
      secret: this.configService.get<string>('jwt.accessSecret'),
      expiresIn: this.configService.get<string>('jwt.accessExpiresIn'),
    });

    // jti keeps two refresh tokens minted in the same millisecond from
    // hashing to the same value; it isn't otherwise read back.
    const refreshToken = this.jwtService.sign(
      { ...payload, jti: randomUUID() },
      {
        secret: this.configService.get<string>('jwt.refreshSecret'),
        expiresIn: this.configService.get<string>('jwt.refreshExpiresIn'),
      },
    );

    const decoded = this.jwtService.decode(refreshToken) as { exp: number };
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(decoded.exp * 1000),
      },
    });

    return { accessToken, refreshToken };
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
