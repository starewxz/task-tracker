import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import cookieParser = require('cookie-parser');
import * as request from 'supertest';
import { io, Socket } from 'socket.io-client';
import type { AddressInfo } from 'net';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * Full WebSocket integration test: a real HTTP server (app.listen) so
 * socket.io-client can actually connect over the wire, rather than mocking
 * the gateway — this is the most faithful way to verify connection auth and
 * room authorization without a browser.
 */
describe('Realtime WebSocket (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  const ownerEmail = `e2e-ws-owner-${Date.now()}@example.com`;
  const memberEmail = `e2e-ws-member-${Date.now()}@example.com`;
  const outsiderEmail = `e2e-ws-outsider-${Date.now()}@example.com`;
  const password = 'StrongPassword123!';

  const sockets: Socket[] = [];

  function connectClient(token?: string): Socket {
    const socket = io(baseUrl, {
      auth: token ? { token } : {},
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    return socket;
  }

  function waitForEvent<T = unknown>(socket: Socket, event: string, timeoutMs = 5000): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Timed out waiting for "${event}"`)),
        timeoutMs,
      );
      socket.once(event, (payload: T) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.listen(0);

    const port = (app.getHttpServer().address() as AddressInfo).port;
    baseUrl = `http://localhost:${port}`;

    prisma = moduleFixture.get(PrismaService);
  });

  afterEach(() => {
    for (const socket of sockets.splice(0)) {
      socket.removeAllListeners();
      socket.disconnect();
    }
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [ownerEmail, memberEmail, outsiderEmail] } },
    });
    await app.close();
  });

  it('authenticates connections, enforces room authorization, and broadcasts task.updated', async () => {
    const server = app.getHttpServer();

    const ownerRegisterRes = await request(server)
      .post('/auth/register')
      .send({ email: ownerEmail, name: 'Owner', password })
      .expect(201);
    const ownerToken: string = ownerRegisterRes.body.accessToken;

    await request(server)
      .post('/auth/register')
      .send({ email: memberEmail, name: 'Member', password })
      .expect(201);

    await request(server)
      .post('/auth/register')
      .send({ email: outsiderEmail, name: 'Outsider', password })
      .expect(201);
    const outsiderLoginRes = await request(server)
      .post('/auth/login')
      .send({ email: outsiderEmail, password })
      .expect(200);
    const outsiderToken: string = outsiderLoginRes.body.accessToken;

    const wsRes = await request(server)
      .post('/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Realtime Workspace' })
      .expect(201);
    const workspaceId: string = wsRes.body.id;

    const projectRes = await request(server)
      .post(`/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Realtime Project' })
      .expect(201);
    const projectId: string = projectRes.body.id;

    const taskRes = await request(server)
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Realtime Task', status: 'TODO' })
      .expect(201);
    const taskId: string = taskRes.body.id;

    await request(server)
      .post(`/workspaces/${workspaceId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: memberEmail })
      .expect(201);
    const memberLoginRes = await request(server)
      .post('/auth/login')
      .send({ email: memberEmail, password })
      .expect(200);
    const memberToken: string = memberLoginRes.body.accessToken;

    // --- Connection authentication ---

    // No token at all -> the server disconnects the socket immediately.
    const anonSocket = connectClient(undefined);
    await waitForEvent(anonSocket, 'disconnect');

    // Garbage token -> also rejected.
    const badTokenSocket = connectClient('not-a-real-jwt');
    await waitForEvent(badTokenSocket, 'disconnect');

    // --- Room authorization ---

    // Owner connects with a valid token and joins the project room.
    const ownerSocket = connectClient(ownerToken);
    await waitForEvent(ownerSocket, 'connect');
    ownerSocket.emit('project:join', { projectId });
    const joinedAck = await waitForEvent<{ projectId: string }>(ownerSocket, 'project:joined');
    expect(joinedAck).toEqual({ projectId });

    // Outsider authenticates fine (valid JWT) but is not a workspace member,
    // so joining the project room must be rejected.
    const outsiderSocket = connectClient(outsiderToken);
    await waitForEvent(outsiderSocket, 'connect');
    outsiderSocket.emit('project:join', { projectId });
    const outsiderJoinError = await waitForEvent<{ message: string }>(
      outsiderSocket,
      'project:join:error',
    );
    expect(outsiderJoinError.message).toEqual(expect.any(String));

    // --- Broadcast on task update ---

    // The outsider is listening for task.updated too, to prove it never
    // arrives outside the room it wasn't allowed to join.
    let outsiderReceivedUpdate = false;
    outsiderSocket.on('task.updated', () => {
      outsiderReceivedUpdate = true;
    });

    const taskUpdatedPromise = waitForEvent<{
      taskId: string;
      projectId: string;
      changes: Record<string, unknown>;
      updatedBy: string;
    }>(ownerSocket, 'task.updated');

    // Member (workspace member, not connected via WS) updates the task's status via HTTP.
    await request(server)
      .patch(`/projects/${projectId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'IN_PROGRESS' })
      .expect(200);

    const event = await taskUpdatedPromise;
    expect(event).toMatchObject({
      taskId,
      projectId,
      changes: { status: 'IN_PROGRESS' },
    });
    expect(event.updatedBy).toEqual(expect.any(String));
    expect(event).not.toHaveProperty('passwordHash');

    // Give any stray broadcast a moment to arrive before asserting it didn't.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(outsiderReceivedUpdate).toBe(false);

    // Cleanup.
    await request(server)
      .delete(`/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
  }, 20000);
});
