import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { WorkspaceRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceAccessService } from './workspace-access.service';
import { WorkspaceMembersService } from './workspace-members.service';

const NOW = new Date('2026-01-01T00:00:00.000Z');

const workspace = {
  id: 'workspace-1',
  name: 'Acme',
  ownerId: 'owner-1',
  createdAt: NOW,
  updatedAt: NOW,
};

const ownerMembership = {
  id: 'member-owner',
  workspaceId: workspace.id,
  userId: 'owner-1',
  role: WorkspaceRole.OWNER,
  createdAt: NOW,
};

const targetUser = {
  id: 'user-2',
  email: 'jane@example.com',
  name: 'Jane Doe',
  passwordHash: 'hash',
  createdAt: NOW,
  updatedAt: NOW,
};

function createPrismaMock() {
  return {
    user: { findUnique: jest.fn() },
    workspaceMember: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
  };
}

function createAccessMock() {
  return {
    requireMember: jest.fn(),
    requireOwner: jest.fn(),
  };
}

describe('WorkspaceMembersService', () => {
  let service: WorkspaceMembersService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let access: ReturnType<typeof createAccessMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    access = createAccessMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkspaceMembersService,
        { provide: PrismaService, useValue: prisma },
        { provide: WorkspaceAccessService, useValue: access },
      ],
    }).compile();

    service = module.get(WorkspaceMembersService);
  });

  describe('addMember', () => {
    it('rejects a non-owner (MEMBER) with 403 and never touches the DB', async () => {
      access.requireOwner.mockRejectedValue(new ForbiddenException());

      await expect(
        service.addMember(workspace.id, 'member-1', { email: targetUser.email }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it('returns 404 when no user exists with that email', async () => {
      access.requireOwner.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.addMember(workspace.id, 'owner-1', { email: 'nobody@example.com' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.workspaceMember.create).not.toHaveBeenCalled();
    });

    it('returns 409 when the user is already a member', async () => {
      access.requireOwner.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.user.findUnique.mockResolvedValue(targetUser);
      prisma.workspaceMember.findUnique.mockResolvedValue({ id: 'existing-member' });

      await expect(
        service.addMember(workspace.id, 'owner-1', { email: targetUser.email }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.workspaceMember.create).not.toHaveBeenCalled();
    });

    it('lets the OWNER add an existing, not-yet-a-member user with MEMBER role', async () => {
      access.requireOwner.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.user.findUnique.mockResolvedValue(targetUser);
      prisma.workspaceMember.findUnique.mockResolvedValue(null);
      prisma.workspaceMember.create.mockResolvedValue({
        id: 'member-2',
        workspaceId: workspace.id,
        userId: targetUser.id,
        role: WorkspaceRole.MEMBER,
        createdAt: NOW,
        user: targetUser,
      });

      const result = await service.addMember(workspace.id, 'owner-1', { email: targetUser.email });

      expect(prisma.workspaceMember.create).toHaveBeenCalledWith({
        data: { workspaceId: workspace.id, userId: targetUser.id, role: WorkspaceRole.MEMBER },
        include: { user: true },
      });
      expect(result).toMatchObject({ userId: targetUser.id, role: WorkspaceRole.MEMBER });
      expect(result).not.toHaveProperty('passwordHash');
    });
  });

  describe('listMembers', () => {
    it('rejects a non-member with the 403/404 raised by requireMember', async () => {
      access.requireMember.mockRejectedValue(new ForbiddenException());

      await expect(service.listMembers(workspace.id, 'stranger')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('lets a MEMBER view the member list without exposing passwordHash', async () => {
      access.requireMember.mockResolvedValue({
        workspace,
        membership: { role: WorkspaceRole.MEMBER },
      });
      prisma.workspaceMember.findMany.mockResolvedValue([
        { ...ownerMembership, user: { ...targetUser, id: 'owner-1' } },
      ]);

      const result = await service.listMembers(workspace.id, 'member-1');

      expect(result[0]).not.toHaveProperty('passwordHash');
      expect(JSON.stringify(result)).not.toContain('hash');
    });
  });

  describe('removeMember', () => {
    it('rejects a non-owner (MEMBER) with 403 and never deletes anything', async () => {
      access.requireOwner.mockRejectedValue(new ForbiddenException());

      await expect(service.removeMember(workspace.id, 'member-1', 'user-2')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.workspaceMember.delete).not.toHaveBeenCalled();
    });

    it('rejects the OWNER trying to remove themselves', async () => {
      access.requireOwner.mockResolvedValue({ workspace, membership: ownerMembership });

      await expect(service.removeMember(workspace.id, 'owner-1', 'owner-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.workspaceMember.delete).not.toHaveBeenCalled();
    });

    it('returns 404 when the target is not a member', async () => {
      access.requireOwner.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.workspaceMember.findUnique.mockResolvedValue(null);

      await expect(service.removeMember(workspace.id, 'owner-1', 'user-2')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('lets the OWNER remove another member', async () => {
      access.requireOwner.mockResolvedValue({ workspace, membership: ownerMembership });
      prisma.workspaceMember.findUnique.mockResolvedValue({
        id: 'member-2',
        workspaceId: workspace.id,
        userId: 'user-2',
        role: WorkspaceRole.MEMBER,
        createdAt: NOW,
      });

      await service.removeMember(workspace.id, 'owner-1', 'user-2');

      expect(prisma.workspaceMember.delete).toHaveBeenCalledWith({ where: { id: 'member-2' } });
    });
  });
});
