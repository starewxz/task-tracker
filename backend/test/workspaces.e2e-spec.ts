import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import cookieParser = require('cookie-parser');
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Workspaces + Members (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const ownerEmail = `e2e-ws-owner-${Date.now()}@example.com`;
  const memberEmail = `e2e-ws-member-${Date.now()}@example.com`;
  const outsiderEmail = `e2e-ws-outsider-${Date.now()}@example.com`;
  const password = 'StrongPassword123!';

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
    await app.init();

    prisma = moduleFixture.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [ownerEmail, memberEmail, outsiderEmail] } },
    });
    await app.close();
  });

  it('runs register -> login -> create workspace -> add member -> member access -> member cannot modify', async () => {
    const server = app.getHttpServer();

    // Register owner and second user.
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

    // Owner creates a workspace.
    const createRes = await request(server)
      .post('/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Acme Workspace' })
      .expect(201);
    expect(createRes.body).toMatchObject({ name: 'Acme Workspace', role: 'OWNER' });
    const workspaceId: string = createRes.body.id;

    // Creator's membership row exists with role OWNER.
    const membersAfterCreateRes = await request(server)
      .get(`/workspaces/${workspaceId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(membersAfterCreateRes.body).toHaveLength(1);
    expect(membersAfterCreateRes.body[0]).toMatchObject({ email: ownerEmail, role: 'OWNER' });

    // A stranger cannot access the workspace (403, not 404 — it exists).
    await request(server)
      .get(`/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // A nonexistent workspace id returns 404.
    await request(server)
      .get('/workspaces/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);

    // Owner adds the second user by email.
    const addMemberRes = await request(server)
      .post(`/workspaces/${workspaceId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: memberEmail })
      .expect(201);
    expect(addMemberRes.body).toMatchObject({ email: memberEmail, role: 'MEMBER' });
    const memberUserId: string = addMemberRes.body.userId;

    // Adding the same user again is a conflict.
    await request(server)
      .post(`/workspaces/${workspaceId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: memberEmail })
      .expect(409);

    // Adding an unknown email is 404.
    await request(server)
      .post(`/workspaces/${workspaceId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'nobody-e2e@example.com' })
      .expect(404);

    // Log in as the new member and verify access.
    const memberLoginRes = await request(server)
      .post('/auth/login')
      .send({ email: memberEmail, password })
      .expect(200);
    const memberToken: string = memberLoginRes.body.accessToken;

    await request(server)
      .get(`/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);

    // Member can view the member list.
    const membersAsMemberRes = await request(server)
      .get(`/workspaces/${workspaceId}/members`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(membersAsMemberRes.body).toHaveLength(2);

    // Member cannot rename or delete the workspace.
    await request(server)
      .patch(`/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ name: 'Hijacked name' })
      .expect(403);

    await request(server)
      .delete(`/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    // Member cannot add other members.
    await request(server)
      .post(`/workspaces/${workspaceId}/members`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ email: outsiderEmail })
      .expect(403);

    // Member cannot remove members either.
    await request(server)
      .delete(`/workspaces/${workspaceId}/members/${memberUserId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    // Owner cannot remove themselves.
    const ownerMeRes = await request(server)
      .get('/users/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    await request(server)
      .delete(`/workspaces/${workspaceId}/members/${ownerMeRes.body.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(403);

    // Owner can rename the workspace.
    const renameRes = await request(server)
      .patch(`/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Renamed Workspace' })
      .expect(200);
    expect(renameRes.body.name).toBe('Renamed Workspace');

    // Owner removes the member.
    await request(server)
      .delete(`/workspaces/${workspaceId}/members/${memberUserId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);

    // The removed member no longer has access.
    await request(server)
      .get(`/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    // Owner deletes the workspace; it's gone for everyone.
    await request(server)
      .delete(`/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);

    await request(server)
      .get(`/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);
  });

  it('GET /workspaces never returns another user’s private workspace', async () => {
    const server = app.getHttpServer();

    const ownerLoginRes = await request(server)
      .post('/auth/login')
      .send({ email: ownerEmail, password })
      .expect(200);
    const ownerToken: string = ownerLoginRes.body.accessToken;

    const createRes = await request(server)
      .post('/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Owner-Only Workspace' })
      .expect(201);
    const privateWorkspaceId: string = createRes.body.id;

    const outsiderLoginRes = await request(server)
      .post('/auth/login')
      .send({ email: outsiderEmail, password })
      .expect(200);
    const outsiderToken: string = outsiderLoginRes.body.accessToken;

    const listRes = await request(server)
      .get('/workspaces')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(200);

    expect(listRes.body.map((w: { id: string }) => w.id)).not.toContain(privateWorkspaceId);

    const ownerListRes = await request(server)
      .get('/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(ownerListRes.body.map((w: { id: string }) => w.id)).toContain(privateWorkspaceId);

    await request(server)
      .delete(`/workspaces/${privateWorkspaceId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
  });
});
