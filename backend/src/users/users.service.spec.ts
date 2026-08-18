import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

const NOW = new Date('2026-01-01T00:00:00.000Z');

const baseUser = {
  id: 'user-1',
  email: 'jane@example.com',
  name: 'Jane Doe',
  passwordHash: 'super-secret-hash',
  createdAt: NOW,
  updatedAt: NOW,
};

function createPrismaMock() {
  return {
    user: {
      findUnique: jest.fn(),
    },
  };
}

describe('UsersService', () => {
  let usersService: UsersService;
  let prisma: ReturnType<typeof createPrismaMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [UsersService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    usersService = module.get(UsersService);
  });

  describe('findById', () => {
    it('returns a safe DTO for an existing user', async () => {
      prisma.user.findUnique.mockResolvedValue(baseUser);

      const result = await usersService.findById(baseUser.id);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: baseUser.id } });
      expect(result).toEqual({
        id: baseUser.id,
        email: baseUser.email,
        name: baseUser.name,
        createdAt: baseUser.createdAt,
        updatedAt: baseUser.updatedAt,
      });
    });

    it('never includes passwordHash in the returned object', async () => {
      prisma.user.findUnique.mockResolvedValue(baseUser);

      const result = await usersService.findById(baseUser.id);

      expect(result).not.toHaveProperty('passwordHash');
      expect(JSON.stringify(result)).not.toContain('super-secret-hash');
    });

    it('throws NotFoundException when the user does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(usersService.findById('missing-id')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('findByEmail', () => {
    it('returns a safe DTO when the email matches an existing user', async () => {
      prisma.user.findUnique.mockResolvedValue(baseUser);

      const result = await usersService.findByEmail('Jane@Example.com');

      // Confirms the lookup normalizes the email the same way register/login do.
      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: 'jane@example.com' } });
      expect(result).not.toHaveProperty('passwordHash');
      expect(result?.email).toBe(baseUser.email);
    });

    it('returns null (not an exception) when no user matches', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      const result = await usersService.findByEmail('nobody@example.com');

      expect(result).toBeNull();
    });
  });
});
