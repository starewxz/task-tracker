import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { WorkspaceRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceAccessService } from './workspace-access.service';

const NOW = new Date('2026-01-01T00:00:00.000Z');

const workspace = {
  id: 'workspace-1',
  name: 'Acme',
  ownerId: 'owner-1',
  createdAt: NOW,
  updatedAt: NOW,
};

function createPrismaMock() {
  return {
    workspace: {
      findUnique: jest.fn(),
    },
    workspaceMember: {
      findUnique: jest.fn(),
    },
  };
}

describe('WorkspaceAccessService', () => {
  let service: WorkspaceAccessService;
  let prisma: ReturnType<typeof createPrismaMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [WorkspaceAccessService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get(WorkspaceAccessService);
  });

  describe('requireMember', () => {
    it('throws NotFoundException when the workspace does not exist', async () => {
      prisma.workspace.findUnique.mockResolvedValue(null);

      await expect(service.requireMember('missing', 'user-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.workspaceMember.findUnique).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when the workspace exists but the user is not a member', async () => {
      prisma.workspace.findUnique.mockResolvedValue(workspace);
      prisma.workspaceMember.findUnique.mockResolvedValue(null);

      await expect(service.requireMember(workspace.id, 'not-a-member')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('returns the workspace and membership for an actual member', async () => {
      const membership = {
        id: 'member-1',
        workspaceId: workspace.id,
        userId: 'user-1',
        role: WorkspaceRole.MEMBER,
        createdAt: NOW,
      };
      prisma.workspace.findUnique.mockResolvedValue(workspace);
      prisma.workspaceMember.findUnique.mockResolvedValue(membership);

      const result = await service.requireMember(workspace.id, 'user-1');

      expect(result).toEqual({ workspace, membership });
    });
  });

  describe('requireOwner', () => {
    it('throws ForbiddenException when the member is not an OWNER', async () => {
      prisma.workspace.findUnique.mockResolvedValue(workspace);
      prisma.workspaceMember.findUnique.mockResolvedValue({
        id: 'member-1',
        workspaceId: workspace.id,
        userId: 'user-1',
        role: WorkspaceRole.MEMBER,
        createdAt: NOW,
      });

      await expect(service.requireOwner(workspace.id, 'user-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('returns the workspace and membership for an OWNER', async () => {
      const membership = {
        id: 'member-1',
        workspaceId: workspace.id,
        userId: 'owner-1',
        role: WorkspaceRole.OWNER,
        createdAt: NOW,
      };
      prisma.workspace.findUnique.mockResolvedValue(workspace);
      prisma.workspaceMember.findUnique.mockResolvedValue(membership);

      const result = await service.requireOwner(workspace.id, 'owner-1');

      expect(result).toEqual({ workspace, membership });
    });
  });
});
