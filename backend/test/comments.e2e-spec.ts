import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import cookieParser = require('cookie-parser');
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Comments (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const ownerEmail = `e2e-comment-owner-${Date.now()}@example.com`;
  const memberEmail = `e2e-comment-member-${Date.now()}@example.com`;
  const member2Email = `e2e-comment-member2-${Date.now()}@example.com`;
  const outsiderEmail = `e2e-comment-outsider-${Date.now()}@example.com`;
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
      where: { email: { in: [ownerEmail, memberEmail, member2Email, outsiderEmail] } },
    });
    await app.close();
  });

  it('runs the full comment authorization flow, including cross-task IDOR', async () => {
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
      .send({ email: member2Email, name: 'Member Two', password })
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

    // Owner sets up workspace -> project -> task, and a second task for the IDOR check.
    const wsRes = await request(server)
      .post('/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Comments Workspace' })
      .expect(201);
    const workspaceId: string = wsRes.body.id;

    const projectRes = await request(server)
      .post(`/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Comments Project' })
      .expect(201);
    const projectId: string = projectRes.body.id;

    const taskRes = await request(server)
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Task with comments' })
      .expect(201);
    const taskId: string = taskRes.body.id;

    const otherTaskRes = await request(server)
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'A different task' })
      .expect(201);
    const otherTaskId: string = otherTaskRes.body.id;

    // Unknown task -> 404.
    await request(server)
      .post('/tasks/00000000-0000-0000-0000-000000000000/comments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ content: 'Ghost comment' })
      .expect(404);

    // Outsider (not a workspace member) cannot access comments at all.
    await request(server)
      .get(`/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);
    await request(server)
      .post(`/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ content: 'Intruder comment' })
      .expect(403);

    // Invalid DTO: empty content, unexpected field.
    await request(server)
      .post(`/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ content: '' })
      .expect(400);
    await request(server)
      .post(`/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ content: 'x', authorId: 'someone-else' })
      .expect(400);

    // Owner adds both members to the workspace.
    await request(server)
      .post(`/workspaces/${workspaceId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: memberEmail })
      .expect(201);
    await request(server)
      .post(`/workspaces/${workspaceId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: member2Email })
      .expect(201);

    const memberLoginRes = await request(server)
      .post('/auth/login')
      .send({ email: memberEmail, password })
      .expect(200);
    const memberToken: string = memberLoginRes.body.accessToken;

    const member2LoginRes = await request(server)
      .post('/auth/login')
      .send({ email: member2Email, password })
      .expect(200);
    const member2Token: string = member2LoginRes.body.accessToken;

    // Member creates a comment; authorId comes from the JWT, author info is safe.
    const createCommentRes = await request(server)
      .post(`/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ content: 'This looks good.' })
      .expect(201);
    expect(createCommentRes.body).toMatchObject({ taskId, content: 'This looks good.' });
    expect(createCommentRes.body.author).toMatchObject({ email: memberEmail });
    expect(createCommentRes.body.author).not.toHaveProperty('passwordHash');
    const commentId: string = createCommentRes.body.id;

    // Both members can view the comment.
    const listRes = await request(server)
      .get(`/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${member2Token}`)
      .expect(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0].id).toBe(commentId);

    // A second member cannot update or delete the first member's comment.
    await request(server)
      .patch(`/tasks/${taskId}/comments/${commentId}`)
      .set('Authorization', `Bearer ${member2Token}`)
      .send({ content: 'Hijacked' })
      .expect(403);
    await request(server)
      .delete(`/tasks/${taskId}/comments/${commentId}`)
      .set('Authorization', `Bearer ${member2Token}`)
      .expect(403);

    // The author can update their own comment.
    const updateRes = await request(server)
      .patch(`/tasks/${taskId}/comments/${commentId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ content: 'This looks good, thanks!' })
      .expect(200);
    expect(updateRes.body.content).toBe('This looks good, thanks!');

    // IDOR: the comment cannot be reached through a different task's URL.
    await request(server)
      .patch(`/tasks/${otherTaskId}/comments/${commentId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ content: 'Should not apply' })
      .expect(404);
    await request(server)
      .delete(`/tasks/${otherTaskId}/comments/${commentId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(404);

    // Unknown comment id -> 404.
    await request(server)
      .patch(`/tasks/${taskId}/comments/00000000-0000-0000-0000-000000000000`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ content: 'x' })
      .expect(404);

    // The OWNER can update/delete any comment, even one they didn't author.
    const ownerUpdateRes = await request(server)
      .patch(`/tasks/${taskId}/comments/${commentId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ content: 'Moderated by owner' })
      .expect(200);
    expect(ownerUpdateRes.body.content).toBe('Moderated by owner');

    await request(server)
      .delete(`/tasks/${taskId}/comments/${commentId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);

    const listAfterDeleteRes = await request(server)
      .get(`/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(listAfterDeleteRes.body).toHaveLength(0);

    // Owner can also create and delete their own comment directly.
    const ownerCommentRes = await request(server)
      .post(`/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ content: 'Owner comment' })
      .expect(201);
    await request(server)
      .delete(`/tasks/${taskId}/comments/${ownerCommentRes.body.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);

    // Cleanup.
    await request(server)
      .delete(`/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
  });
});
