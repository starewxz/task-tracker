import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import cookieParser = require('cookie-parser');
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Projects (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const ownerEmail = `e2e-proj-owner-${Date.now()}@example.com`;
  const memberEmail = `e2e-proj-member-${Date.now()}@example.com`;
  const outsiderEmail = `e2e-proj-outsider-${Date.now()}@example.com`;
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

  it('runs register -> create workspace -> create project -> add member -> member access -> outsider denied', async () => {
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

    // Owner creates a workspace.
    const createWsRes = await request(server)
      .post('/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Project Workspace' })
      .expect(201);
    const workspaceId: string = createWsRes.body.id;

    // A second, unrelated workspace + project — used to prove cross-workspace IDOR is blocked.
    const otherWsRes = await request(server)
      .post('/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Other Workspace' })
      .expect(201);
    const otherWorkspaceId: string = otherWsRes.body.id;

    // Nonexistent workspace -> 404.
    await request(server)
      .post('/workspaces/00000000-0000-0000-0000-000000000000/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Ghost Project' })
      .expect(404);

    // Outsider (not a member) cannot create a project -> 403.
    await request(server)
      .post(`/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ name: 'Intruder Project' })
      .expect(403);

    // Owner creates a project.
    const createProjectRes = await request(server)
      .post(`/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Website Revamp', description: 'Q1 redesign' })
      .expect(201);
    expect(createProjectRes.body).toMatchObject({
      workspaceId,
      name: 'Website Revamp',
      description: 'Q1 redesign',
    });
    const projectId: string = createProjectRes.body.id;

    // Invalid DTO: missing required name -> 400.
    await request(server)
      .post(`/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ description: 'No name here' })
      .expect(400);

    // Invalid DTO: unexpected field -> 400 (forbidNonWhitelisted).
    await request(server)
      .post(`/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Sneaky', workspaceId: otherWorkspaceId })
      .expect(400);

    // Outsider cannot view the workspace's projects at all.
    await request(server)
      .get(`/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);
    await request(server)
      .get(`/workspaces/${workspaceId}/projects/${projectId}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // Owner adds the member to the workspace.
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

    // Member can list and view projects.
    const listAsMemberRes = await request(server)
      .get(`/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(listAsMemberRes.body).toHaveLength(1);
    expect(listAsMemberRes.body[0].id).toBe(projectId);

    await request(server)
      .get(`/workspaces/${workspaceId}/projects/${projectId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);

    // Member cannot create, update, or delete projects.
    await request(server)
      .post(`/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ name: 'Member Project' })
      .expect(403);

    await request(server)
      .patch(`/workspaces/${workspaceId}/projects/${projectId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ name: 'Hijacked name' })
      .expect(403);

    await request(server)
      .delete(`/workspaces/${workspaceId}/projects/${projectId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    // A real project id, requested through the wrong (but accessible) workspace, is a plain 404.
    await request(server)
      .get(`/workspaces/${otherWorkspaceId}/projects/${projectId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);
    await request(server)
      .patch(`/workspaces/${otherWorkspaceId}/projects/${projectId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Should not apply' })
      .expect(404);
    await request(server)
      .delete(`/workspaces/${otherWorkspaceId}/projects/${projectId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);

    // Unknown project id within the real workspace -> 404.
    await request(server)
      .get(`/workspaces/${workspaceId}/projects/00000000-0000-0000-0000-000000000000`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);

    // Owner can update the project.
    const updateRes = await request(server)
      .patch(`/workspaces/${workspaceId}/projects/${projectId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ description: 'Updated description' })
      .expect(200);
    expect(updateRes.body).toMatchObject({
      name: 'Website Revamp',
      description: 'Updated description',
    });

    // Owner deletes the project.
    await request(server)
      .delete(`/workspaces/${workspaceId}/projects/${projectId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);

    // It's gone for everyone.
    await request(server)
      .get(`/workspaces/${workspaceId}/projects/${projectId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);

    await request(server)
      .delete(`/workspaces/${otherWorkspaceId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
    await request(server)
      .delete(`/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
  });
});
