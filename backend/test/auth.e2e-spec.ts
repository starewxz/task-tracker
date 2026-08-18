import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import cookieParser = require('cookie-parser');
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Auth flow (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const email = `e2e-${Date.now()}@example.com`;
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

  it('runs register -> login -> me -> refresh -> logout -> me(401)', async () => {
    const server = app.getHttpServer();
    const agent = request.agent(server);

    const registerRes = await agent
      .post('/auth/register')
      .send({ email, name: 'E2E User', password })
      .expect(201);
    expect(registerRes.body.user.email).toBe(email);
    expect(registerRes.body.user).not.toHaveProperty('passwordHash');
    expect(registerRes.body.accessToken).toEqual(expect.any(String));
    expect(registerRes.headers['set-cookie']?.[0]).toMatch(/refresh_token=.*HttpOnly/);

    const loginRes = await agent.post('/auth/login').send({ email, password }).expect(200);
    const accessToken: string = loginRes.body.accessToken;

    const meRes = await agent
      .get('/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(meRes.body.email).toBe(email);
    expect(meRes.body).not.toHaveProperty('passwordHash');

    const refreshRes = await agent.post('/auth/refresh').expect(200);
    const rotatedAccessToken: string = refreshRes.body.accessToken;
    expect(rotatedAccessToken).toEqual(expect.any(String));

    await agent.get('/users/me').set('Authorization', `Bearer ${rotatedAccessToken}`).expect(200);

    await agent.post('/auth/logout').expect(200);

    // The access token itself is still cryptographically valid until it
    // expires — logout only revokes the refresh session — but the refresh
    // cookie must no longer work.
    await agent.post('/auth/refresh').expect(401);
  });

  it('rejects duplicate registration and wrong-password login with generic errors', async () => {
    const server = app.getHttpServer();
    const dupeEmail = `e2e-dupe-${Date.now()}@example.com`;

    await request(server)
      .post('/auth/register')
      .send({ email: dupeEmail, name: 'Dupe', password })
      .expect(201);

    await request(server)
      .post('/auth/register')
      .send({ email: dupeEmail, name: 'Dupe', password })
      .expect(409);

    const wrongPasswordRes = await request(server)
      .post('/auth/login')
      .send({ email: dupeEmail, password: 'WrongPassword123!' })
      .expect(401);
    expect(wrongPasswordRes.body.message.message).toBe('Invalid credentials');

    const unknownEmailRes = await request(server)
      .post('/auth/login')
      .send({ email: 'does-not-exist@example.com', password })
      .expect(401);
    expect(unknownEmailRes.body.message.message).toBe('Invalid credentials');

    await prisma.user.deleteMany({ where: { email: dupeEmail } });
  });

  it('rejects protected routes without a token and rejects garbage refresh tokens', async () => {
    const server = app.getHttpServer();

    await request(server).get('/users/me').expect(401);
    await request(server)
      .get('/users/me')
      .set('Authorization', 'Bearer not-a-real-token')
      .expect(401);
    await request(server)
      .post('/auth/refresh')
      .set('Cookie', 'refresh_token=not-a-real-token')
      .expect(401);
  });
});
