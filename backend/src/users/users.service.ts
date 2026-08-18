import { Injectable, NotFoundException } from '@nestjs/common';
import { normalizeEmail } from '../common/utils/email';
import { PrismaService } from '../prisma/prisma.service';
import { UserResponseDto } from './dto/user-response.dto';
import { toUserResponseDto } from './user.mapper';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resolves a specific, expected-to-exist user (e.g. the caller's own id
   * from a validated JWT). Throws when missing, since callers here are
   * asking "give me this exact user," not checking whether one exists.
   */
  async findById(id: string): Promise<UserResponseDto> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return toUserResponseDto(user);
  }

  /**
   * Internal lookup for future features (e.g. workspace invitations) that
   * need to check whether an email belongs to an existing account —
   * absence is an expected outcome there, not an error, so this returns
   * null instead of throwing. Not exposed as an HTTP endpoint.
   */
  async findByEmail(email: string): Promise<UserResponseDto | null> {
    const user = await this.prisma.user.findUnique({
      where: { email: normalizeEmail(email) },
    });
    return user ? toUserResponseDto(user) : null;
  }
}
