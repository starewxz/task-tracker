import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import cookieParser = require('cookie-parser');
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

describe('GET /users/me (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const email = `e2e-users-${Date.now()}@example.com`;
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
    await prisma.user.deleteMany({ where: { email } });
    await app.close();
  });

  it('returns the authenticated user profile with no sensitive fields', async () => {
    const server = app.getHttpServer();

    const registerRes = await request(server)
      .post('/auth/register')
      .send({ email, name: 'Users E2E', password })
      .expect(201);
    const accessToken: string = registerRes.body.accessToken;

    const meRes = await request(server)
      .get('/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(meRes.body).toMatchObject({
      email,
      name: 'Users E2E',
    });
    expect(meRes.body.id).toEqual(expect.any(String));
    expect(meRes.body.createdAt).toEqual(expect.any(String));
    expect(meRes.body.updatedAt).toEqual(expect.any(String));

    // Exhaustive check: no sensitive or unexpected field sneaks through,
    // not just that passwordHash specifically is absent.
    expect(Object.keys(meRes.body).sort()).toEqual(
      ['id', 'email', 'name', 'createdAt', 'updatedAt'].sort(),
    );
    expect(meRes.body).not.toHaveProperty('passwordHash');
    expect(meRes.body).not.toHaveProperty('refreshTokens');
    expect(JSON.stringify(meRes.body)).not.toMatch(/token/i);
  });

  it('rejects a request with no access token', async () => {
    await request(app.getHttpServer()).get('/users/me').expect(401);
  });

  it('rejects a request with a malformed/invalid access token', async () => {
    await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', 'Bearer not-a-real-token')
      .expect(401);
  });

  it('returns 404 when the token is valid but the user no longer exists', async () => {
    const server = app.getHttpServer();
    const deletedEmail = `e2e-users-deleted-${Date.now()}@example.com`;

    const registerRes = await request(server)
      .post('/auth/register')
      .send({ email: deletedEmail, name: 'Soon Deleted', password })
      .expect(201);
    const accessToken: string = registerRes.body.accessToken;
    const userId: string = registerRes.body.user.id;

    await prisma.user.delete({ where: { id: userId } });

    await request(server)
      .get('/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);
  });
});
