import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';
import { RealtimeGateway } from './realtime.gateway';

function createSocketMock(overrides: Record<string, unknown> = {}) {
  return {
    id: 'socket-1',
    handshake: { auth: {}, headers: {} },
    data: {} as Record<string, unknown>,
    emit: jest.fn(),
    disconnect: jest.fn(),
    join: jest.fn(),
    ...overrides,
  };
}

function createJwtMock() {
  return { verifyAsync: jest.fn() };
}

function createConfigMock() {
  return { get: jest.fn().mockReturnValue('test-access-secret') };
}

function createPrismaMock() {
  return { project: { findUnique: jest.fn() } };
}

function createWorkspaceAccessMock() {
  return { requireMember: jest.fn(), requireOwner: jest.fn() };
}

describe('RealtimeGateway', () => {
  let gateway: RealtimeGateway;
  let jwtService: ReturnType<typeof createJwtMock>;
  let prisma: ReturnType<typeof createPrismaMock>;
  let workspaceAccess: ReturnType<typeof createWorkspaceAccessMock>;

  beforeEach(async () => {
    jwtService = createJwtMock();
    prisma = createPrismaMock();
    workspaceAccess = createWorkspaceAccessMock();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RealtimeGateway,
        { provide: JwtService, useValue: jwtService },
        { provide: ConfigService, useValue: createConfigMock() },
        { provide: PrismaService, useValue: prisma },
        { provide: WorkspaceAccessService, useValue: workspaceAccess },
      ],
    }).compile();

    gateway = module.get(RealtimeGateway);
  });

  describe('handleConnection', () => {
    it('disconnects a client that sends no token', async () => {
      const client = createSocketMock();

      await gateway.handleConnection(client as never);

      expect(client.emit).toHaveBeenCalledWith(
        'error',
        expect.objectContaining({ message: expect.any(String) }),
      );
      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(jwtService.verifyAsync).not.toHaveBeenCalled();
    });

    it('disconnects a client whose token fails verification', async () => {
      const client = createSocketMock({ handshake: { auth: { token: 'bad-token' }, headers: {} } });
      jwtService.verifyAsync.mockRejectedValue(new Error('invalid signature'));

      await gateway.handleConnection(client as never);

      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(client.data.userId).toBeUndefined();
    });

    it('accepts a client with a valid token and attaches the userId', async () => {
      const client = createSocketMock({
        handshake: { auth: { token: 'good-token' }, headers: {} },
      });
      jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1' });

      await gateway.handleConnection(client as never);

      expect(client.data.userId).toBe('user-1');
      expect(client.disconnect).not.toHaveBeenCalled();
    });

    it('also accepts a token supplied via the Authorization header', async () => {
      const client = createSocketMock({
        handshake: { auth: {}, headers: { authorization: 'Bearer good-token' } },
      });
      jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1' });

      await gateway.handleConnection(client as never);

      expect(client.data.userId).toBe('user-1');
    });
  });

  describe('handleJoinProject', () => {
    it('rejects an unauthenticated socket (no userId attached)', async () => {
      const client = createSocketMock();

      await gateway.handleJoinProject(client as never, { projectId: 'project-1' });

      expect(client.emit).toHaveBeenCalledWith('project:join:error', expect.any(Object));
      expect(client.join).not.toHaveBeenCalled();
      expect(prisma.project.findUnique).not.toHaveBeenCalled();
    });

    it('rejects a join request with no projectId', async () => {
      const client = createSocketMock({ data: { userId: 'user-1' } });

      await gateway.handleJoinProject(client as never, {});

      expect(client.emit).toHaveBeenCalledWith('project:join:error', expect.any(Object));
      expect(client.join).not.toHaveBeenCalled();
    });

    it('rejects joining a nonexistent project without leaking that fact', async () => {
      const client = createSocketMock({ data: { userId: 'user-1' } });
      prisma.project.findUnique.mockResolvedValue(null);

      await gateway.handleJoinProject(client as never, { projectId: 'missing-project' });

      expect(client.emit).toHaveBeenCalledWith(
        'project:join:error',
        expect.objectContaining({ message: expect.any(String) }),
      );
      expect(client.join).not.toHaveBeenCalled();
      expect(workspaceAccess.requireMember).not.toHaveBeenCalled();
    });

    it('rejects a user who is not a member of the project’s workspace', async () => {
      const client = createSocketMock({ data: { userId: 'outsider' } });
      prisma.project.findUnique.mockResolvedValue({ workspaceId: 'workspace-1' });
      workspaceAccess.requireMember.mockRejectedValue(new ForbiddenException());

      await gateway.handleJoinProject(client as never, { projectId: 'project-1' });

      expect(client.emit).toHaveBeenCalledWith('project:join:error', expect.any(Object));
      expect(client.join).not.toHaveBeenCalled();
    });

    it('joins the project room for an authorized workspace member', async () => {
      const client = createSocketMock({ data: { userId: 'member-1' } });
      prisma.project.findUnique.mockResolvedValue({ workspaceId: 'workspace-1' });
      workspaceAccess.requireMember.mockResolvedValue({});

      await gateway.handleJoinProject(client as never, { projectId: 'project-1' });

      expect(client.join).toHaveBeenCalledWith('project:project-1');
      expect(client.emit).toHaveBeenCalledWith('project:joined', { projectId: 'project-1' });
    });
  });

  describe('emitTaskUpdated', () => {
    it('broadcasts only to the task’s project room', () => {
      const emit = jest.fn();
      const to = jest.fn().mockReturnValue({ emit });
      (gateway as unknown as { server: { to: typeof to } }).server = { to };

      const payload = {
        taskId: 'task-1',
        projectId: 'project-1',
        changes: { status: 'DONE' as const },
        updatedBy: 'user-1',
      };
      gateway.emitTaskUpdated(payload);

      expect(to).toHaveBeenCalledWith('project:project-1');
      expect(emit).toHaveBeenCalledWith('task.updated', payload);
    });
  });
});
