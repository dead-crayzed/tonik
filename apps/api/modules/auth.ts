import { randomBytes, randomUUID, scrypt as derive, timingSafeEqual, createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { User } from '../../../packages/contracts/index.ts';
import type { Query } from '../db/application.ts';
import { fail, input, limiter, methodNotAllowed, text, type Context } from '../http/request.ts';

const scrypt = promisify(derive);
const authLimit = limiter(10);
const lifetime = 7 * 86400;
const credentials = z.object({
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(10).max(128),
});
const registration = credentials.extend({
  name: text(80),
  role: z.enum(['artist', 'listener']).default('artist'),
});
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
function sessionToken(req: IncomingMessage, name: Context['sessionName']) {
  return new RegExp('(?:^|;\\s*)' + name + '=([a-f0-9]{64})(?:;|$)').exec(req.headers.cookie || '')?.[1];
}
function setCookie(ctx: Context, token: string) {
  ctx.response.setHeader(
    'Set-Cookie',
    `${ctx.sessionName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${token ? lifetime : 0}${ctx.secure ? '; Secure' : ''}`,
  );
}
const fields = 'u.id,u.email,u.name,u.role,a.id AS "artistId"';
export async function currentUser(db: Query, req: IncomingMessage, name: Context['sessionName']) {
  const token = sessionToken(req, name);
  if (!token) return null;
  return (
    (await db.get<User>(
      `SELECT ${fields} FROM sessions s JOIN users u ON u.id=s.user_id
    LEFT JOIN artists a ON a.owner_id=u.id WHERE s.token=? AND s.expires>? AND u.blocked=0`,
      tokenHash(token),
      Date.now(),
    )) ?? null
  );
}
async function register(ctx: Context) {
  const { name, email, password, role } = await input(ctx, registration);
  const salt = randomBytes(16).toString('hex');
  const hash = `${salt}:${((await scrypt(password, salt, 64)) as Buffer).toString('hex')}`;
  const id = randomUUID();
  return ctx.db.transaction(async (tx) => {
    const inserted = await tx.run(
      'INSERT INTO users(id,email,name,password,role,created) VALUES(?,?,?,?,?,?) ON CONFLICT(email) DO NOTHING',
      id,
      email,
      name,
      hash,
      role,
      Date.now(),
    );
    if (!inserted) fail('Этот email уже зарегистрирован.', 409);
    if (role === 'artist') await tx.run('INSERT INTO artists(id,owner_id,name) VALUES(?,?,?)', id, id, name);
    return id;
  });
}
async function login(ctx: Context) {
  const { email, password } = await input(ctx, credentials);
  const user = await ctx.db.get<{ password: string; id: string; blocked: number }>(
    'SELECT password,id,blocked FROM users WHERE email=?',
    email,
  );
  const [salt = 'invalid-account', expected = '00'.repeat(64)] = user?.password.split(':') ?? [];
  const actual = (await scrypt(password, salt, 64)) as Buffer;
  if (!timingSafeEqual(actual, Buffer.from(expected, 'hex')) || !user)
    fail('Неверный email или пароль.', 401);
  if (user.blocked) fail('Аккаунт заблокирован.', 403);
  return user.id;
}
export async function auth(ctx: Context) {
  const { request, db, method, path, send } = ctx;
  if (path === '/session' && method === 'GET') return send({ user: ctx.user });
  if (method !== 'POST') methodNotAllowed();
  const old = sessionToken(request, ctx.sessionName);
  if (path === '/logout') {
    if (old) await db.run('DELETE FROM sessions WHERE token=?', tokenHash(old));
    setCookie(ctx, '');
    return send({ ok: true });
  }
  if (path !== '/register' && path !== '/login') methodNotAllowed();
  authLimit(request.socket?.remoteAddress || 'local', ctx.response);
  const id = await (path === '/register' ? register(ctx) : login(ctx));
  const token = randomBytes(32).toString('hex');
  const user = await db.transaction(async (tx) => {
    const profile = await tx.get<User>(
      `SELECT ${fields} FROM users u LEFT JOIN artists a ON a.owner_id=u.id WHERE u.id=? AND u.blocked=0`,
      id,
    );
    if (!profile) fail('Аккаунт недоступен.', 403);
    await tx.run('DELETE FROM sessions WHERE expires<=? OR token=?', Date.now(), tokenHash(old ?? ''));
    await tx.run(
      'INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)',
      tokenHash(token),
      id,
      Date.now() + lifetime * 1000,
    );
    return profile;
  });
  setCookie(ctx, token);
  send({ user });
}
