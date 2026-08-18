import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import cookieParser = require('cookie-parser');
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Tasks (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const ownerEmail = `e2e-task-owner-${Date.now()}@example.com`;
  const memberEmail = `e2e-task-member-${Date.now()}@example.com`;
  const outsiderEmail = `e2e-task-outsider-${Date.now()}@example.com`;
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

  it('runs register -> workspace -> project -> task -> member access -> outsider denied -> cross-project IDOR', async () => {
    const server = app.getHttpServer();

    const ownerRegisterRes = await request(server)
      .post('/auth/register')
      .send({ email: ownerEmail, name: 'Owner', password })
      .expect(201);
    const ownerToken: string = ownerRegisterRes.body.accessToken;
    const ownerId: string = ownerRegisterRes.body.user.id;

    await request(server)
      .post('/auth/register')
      .send({ email: memberEmail, name: 'Member', password })
      .expect(201);

    const outsiderRegisterRes = await request(server)
      .post('/auth/register')
      .send({ email: outsiderEmail, name: 'Outsider', password })
      .expect(201);
    const outsiderToken: string = outsiderRegisterRes.body.accessToken;
    const outsiderId: string = outsiderRegisterRes.body.user.id;

    // Owner creates a workspace + project.
    const wsRes = await request(server)
      .post('/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Task Workspace' })
      .expect(201);
    const workspaceId: string = wsRes.body.id;

    const projectRes = await request(server)
      .post(`/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Project A' })
      .expect(201);
    const projectId: string = projectRes.body.id;

    // A second project (same workspace) used for the cross-project IDOR check.
    const projectBRes = await request(server)
      .post(`/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Project B' })
      .expect(201);
    const projectBId: string = projectBRes.body.id;

    // Unknown project -> 404.
    await request(server)
      .post('/projects/00000000-0000-0000-0000-000000000000/tasks')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Ghost task' })
      .expect(404);

    // Outsider (not a workspace member) cannot create a task -> 403.
    await request(server)
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ title: 'Intruder task' })
      .expect(403);

    // Assignee outside the workspace is rejected -> 400.
    await request(server)
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Bad assignee task', assigneeId: outsiderId })
      .expect(400);

    // Invalid enum / invalid uuid / invalid date / unexpected field -> 400.
    await request(server)
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Bad status', status: 'NOT_A_STATUS' })
      .expect(400);
    await request(server)
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Bad priority', priority: 'URGENT' })
      .expect(400);
    await request(server)
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Bad assignee id', assigneeId: 'not-a-uuid' })
      .expect(400);
    await request(server)
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Bad date', dueDate: 'not-a-date' })
      .expect(400);
    await request(server)
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Sneaky', creatorId: outsiderId })
      .expect(400);

    // Owner creates a real task, self-assigned. creatorId always comes from the JWT.
    const createTaskRes = await request(server)
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Implement authentication',
        description: 'Finish JWT authentication',
        status: 'TODO',
        priority: 'HIGH',
        assigneeId: ownerId,
        dueDate: '2026-08-25T12:00:00.000Z',
      })
      .expect(201);
    expect(createTaskRes.body).toMatchObject({
      projectId,
      title: 'Implement authentication',
      creatorId: ownerId,
      assigneeId: ownerId,
    });
    const taskId: string = createTaskRes.body.id;

    // A task in Project B, used for the cross-project IDOR check.
    const taskBRes = await request(server)
      .post(`/projects/${projectBId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Task in Project B' })
      .expect(201);
    const taskBId: string = taskBRes.body.id;

    // Outsider cannot list/view tasks at all.
    await request(server)
      .get(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);
    await request(server)
      .get(`/projects/${projectId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // IDOR: Task B requested through Project A's URL must not be returned.
    await request(server)
      .get(`/projects/${projectId}/tasks/${taskBId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);

    // Unknown task id within a real project -> 404.
    await request(server)
      .get(`/projects/${projectId}/tasks/00000000-0000-0000-0000-000000000000`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);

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
    const memberMeRes = await request(server)
      .get('/users/me')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    const memberId: string = memberMeRes.body.id;

    // Member can list and view tasks.
    const listAsMemberRes = await request(server)
      .get(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(listAsMemberRes.body.data).toHaveLength(1);
    expect(listAsMemberRes.body.data[0].id).toBe(taskId);
    expect(listAsMemberRes.body.meta).toMatchObject({
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
    });

    await request(server)
      .get(`/projects/${projectId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);

    // Member can update a task, including reassigning to a fellow workspace member.
    const updateRes = await request(server)
      .patch(`/projects/${projectId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ status: 'IN_PROGRESS', assigneeId: memberId })
      .expect(200);
    expect(updateRes.body).toMatchObject({ status: 'IN_PROGRESS', assigneeId: memberId });

    // Member cannot delete a task.
    await request(server)
      .delete(`/projects/${projectId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    // projectId cannot be changed through update (rejected as an unexpected field).
    await request(server)
      .patch(`/projects/${projectId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ projectId: projectBId })
      .expect(400);

    // Owner deletes the task.
    await request(server)
      .delete(`/projects/${projectId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);

    await request(server)
      .get(`/projects/${projectId}/tasks/${taskId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);

    // Cleanup.
    await request(server)
      .delete(`/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
  });

  it('supports filtering, pagination, and records task history atomically', async () => {
    const server = app.getHttpServer();

    const ownerLoginRes = await request(server)
      .post('/auth/login')
      .send({ email: ownerEmail, password })
      .expect(200);
    const ownerToken: string = ownerLoginRes.body.accessToken;
    const ownerMeRes = await request(server)
      .get('/users/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const ownerId: string = ownerMeRes.body.id;

    const outsiderLoginRes = await request(server)
      .post('/auth/login')
      .send({ email: outsiderEmail, password })
      .expect(200);
    const outsiderToken: string = outsiderLoginRes.body.accessToken;

    const wsRes = await request(server)
      .post('/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Filter/History Workspace' })
      .expect(201);
    const workspaceId: string = wsRes.body.id;

    const projectRes = await request(server)
      .post(`/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Filter Project' })
      .expect(201);
    const projectId: string = projectRes.body.id;

    // Invalid filter/pagination query values -> 400.
    await request(server)
      .get(`/projects/${projectId}/tasks?status=NOT_A_STATUS`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(400);
    await request(server)
      .get(`/projects/${projectId}/tasks?priority=URGENT`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(400);
    await request(server)
      .get(`/projects/${projectId}/tasks?limit=101`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(400);
    await request(server)
      .get(`/projects/${projectId}/tasks?page=0`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(400);

    // 25 TODO/LOW tasks + 1 IN_PROGRESS/HIGH task, self-assigned, to exercise filters + pagination.
    for (let i = 0; i < 25; i++) {
      await request(server)
        .post(`/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ title: `Bulk task ${i}`, status: 'TODO', priority: 'LOW' })
        .expect(201);
    }
    const targetTaskRes = await request(server)
      .post(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Needle task',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        assigneeId: ownerId,
      })
      .expect(201);
    const targetTaskId: string = targetTaskRes.body.id;

    // Filter by status alone.
    const byStatusRes = await request(server)
      .get(`/projects/${projectId}/tasks?status=IN_PROGRESS`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(byStatusRes.body.data).toHaveLength(1);
    expect(byStatusRes.body.data[0].id).toBe(targetTaskId);

    // Filter by priority alone.
    const byPriorityRes = await request(server)
      .get(`/projects/${projectId}/tasks?priority=HIGH`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(byPriorityRes.body.data).toHaveLength(1);

    // Filter by assignee alone.
    const byAssigneeRes = await request(server)
      .get(`/projects/${projectId}/tasks?assigneeId=${ownerId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(byAssigneeRes.body.data).toHaveLength(1);

    // Combined filters narrow to exactly the one matching task.
    const combinedRes = await request(server)
      .get(`/projects/${projectId}/tasks?status=IN_PROGRESS&priority=HIGH&assigneeId=${ownerId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(combinedRes.body.data).toHaveLength(1);
    expect(combinedRes.body.data[0].id).toBe(targetTaskId);

    // A filter combination matching nothing returns an empty page, not an error.
    const noMatchRes = await request(server)
      .get(`/projects/${projectId}/tasks?status=DONE`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(noMatchRes.body.data).toHaveLength(0);
    expect(noMatchRes.body.meta.total).toBe(0);

    // Default pagination: page=1, limit=20, out of 26 total tasks.
    const defaultPageRes = await request(server)
      .get(`/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(defaultPageRes.body.data).toHaveLength(20);
    expect(defaultPageRes.body.meta).toMatchObject({
      page: 1,
      limit: 20,
      total: 26,
      totalPages: 2,
    });

    // Custom page/limit.
    const customPageRes = await request(server)
      .get(`/projects/${projectId}/tasks?page=2&limit=10`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(customPageRes.body.data).toHaveLength(10);
    expect(customPageRes.body.meta).toMatchObject({ page: 2, limit: 10, total: 26, totalPages: 3 });

    // Filtering + pagination combined.
    const filteredPageRes = await request(server)
      .get(`/projects/${projectId}/tasks?status=TODO&page=1&limit=10`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(filteredPageRes.body.data).toHaveLength(10);
    expect(filteredPageRes.body.meta).toMatchObject({ page: 1, limit: 10, total: 25 });

    // --- Task history ---

    // No history yet for a freshly created task.
    const emptyHistoryRes = await request(server)
      .get(`/tasks/${targetTaskId}/history`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(emptyHistoryRes.body).toHaveLength(0);

    // Re-sending the same status creates no history entry.
    await request(server)
      .patch(`/projects/${projectId}/tasks/${targetTaskId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'IN_PROGRESS' })
      .expect(200);
    const noChangeHistoryRes = await request(server)
      .get(`/tasks/${targetTaskId}/history`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(noChangeHistoryRes.body).toHaveLength(0);

    // Changing status + priority together creates two history entries, atomically.
    await request(server)
      .patch(`/projects/${projectId}/tasks/${targetTaskId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'DONE', priority: 'MEDIUM' })
      .expect(200);
    const historyRes = await request(server)
      .get(`/tasks/${targetTaskId}/history`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(historyRes.body).toHaveLength(2);
    const fields = historyRes.body.map((entry: { field: string }) => entry.field).sort();
    expect(fields).toEqual(['priority', 'status']);
    const statusEntry = historyRes.body.find(
      (entry: { field: string }) => entry.field === 'status',
    );
    expect(statusEntry).toMatchObject({ oldValue: 'IN_PROGRESS', newValue: 'DONE' });
    expect(statusEntry.user).toMatchObject({ id: ownerId });
    expect(statusEntry.user).not.toHaveProperty('passwordHash');

    // Non-member cannot view history or the task list.
    await request(server)
      .get(`/tasks/${targetTaskId}/history`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // Cleanup.
    await request(server)
      .delete(`/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
  }, 30000);
});
