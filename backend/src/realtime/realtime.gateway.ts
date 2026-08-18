import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { TaskStatus } from '@prisma/client';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';

export interface TaskUpdatedEvent {
  taskId: string;
  projectId: string;
  changes: Partial<{ status: TaskStatus; assigneeId: string | null }>;
  updatedBy: string;
}

interface AccessTokenPayload {
  sub: string;
}

export function projectRoom(projectId: string): string {
  return `project:${projectId}`;
}

/**
 * Connections and room membership only — no business logic here.
 * Task mutations (and the authorization/history/transaction behind them)
 * stay in TasksService; it calls emitTaskUpdated() once its transaction has
 * committed. Reuses the same JWT access-token secret as the HTTP JwtStrategy
 * rather than a second auth mechanism.
 */
@WebSocketGateway({ cors: { origin: process.env.FRONTEND_URL ?? 'http://localhost:5173' } })
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly workspaceAccess: WorkspaceAccessService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    const token = this.extractToken(client);
    if (!token) {
      client.emit('error', { message: 'Authentication required' });
      client.disconnect(true);
      return;
    }

    try {
      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token, {
        secret: this.configService.get<string>('jwt.accessSecret'),
      });
      client.data.userId = payload.sub;
    } catch {
      client.emit('error', { message: 'Invalid or expired token' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`Client disconnected: ${client.id}`);
  }

  /**
   * A client must be an actual member of the project's workspace to join
   * its room — resolved the same way TasksService resolves it (project ->
   * workspaceId), then delegated to the existing WorkspaceAccessService, so
   * this can't be used to probe project/workspace existence either.
   */
  @SubscribeMessage('project:join')
  async handleJoinProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { projectId?: string },
  ): Promise<void> {
    const userId = client.data.userId as string | undefined;
    const projectId = body?.projectId;

    if (!userId) {
      client.emit('project:join:error', { message: 'Unauthorized' });
      return;
    }
    if (!projectId) {
      client.emit('project:join:error', { message: 'projectId is required' });
      return;
    }

    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { workspaceId: true },
    });
    if (!project) {
      client.emit('project:join:error', { message: 'Not authorized to join this project room' });
      return;
    }

    try {
      await this.workspaceAccess.requireMember(project.workspaceId, userId);
    } catch {
      client.emit('project:join:error', { message: 'Not authorized to join this project room' });
      return;
    }

    await client.join(projectRoom(projectId));
    client.emit('project:joined', { projectId });
  }

  emitTaskUpdated(payload: TaskUpdatedEvent): void {
    this.server.to(projectRoom(payload.projectId)).emit('task.updated', payload);
  }

  private extractToken(client: Socket): string | undefined {
    const authToken = client.handshake.auth?.token as string | undefined;
    if (authToken) {
      return authToken;
    }
    const header = client.handshake.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      return header.slice('Bearer '.length);
    }
    return undefined;
  }
}
