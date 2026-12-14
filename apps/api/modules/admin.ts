import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Dashboard } from '../../../packages/contracts/index.ts';
import { requirePublished } from '../catalog/tracks.ts';
import { authorize, fail, found, id, input, methodNotAllowed, text, type Context } from '../http/request.ts';

export async function report(ctx: Context) {
  const user = authorize(ctx);
  if (ctx.method !== 'POST') methodNotAllowed();
  const { track, message } = await input(ctx, z.object({ track: id, message: text(700) }));
  await requirePublished(ctx.db, track);
  await ctx.db.run(
    `INSERT INTO reports(id,user_id,track_id,message,created) VALUES(?,?,?,?,?)
    ON CONFLICT(user_id,track_id) DO UPDATE SET message=excluded.message,created=excluded.created`,
    randomUUID(),
    user.id,
    track,
    message,
    Date.now(),
  );
  ctx.send({ ok: true }, 201);
}
async function overview({ db, url }: Context): Promise<Dashboard> {
  const page = Number(url.searchParams.get('page') ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 100000) fail('Проверь номер страницы.');
  const size = 15;
  const params = [size + 1, (page - 1) * size];
  const users = await db.all<Dashboard['users'][number]>(
    'SELECT id,name,role,blocked FROM users ORDER BY created DESC,id LIMIT ? OFFSET ?',
    ...params,
  );
  const releases = await db.all<Dashboard['releases'][number]>(
    `SELECT t.id,t.title,a.name AS author,t.state,t.reason,
    (SELECT COUNT(*) FROM reports WHERE track_id=t.id) AS reports FROM tracks t JOIN artists a ON a.id=t.artist_id
    WHERE t.state IN ('published','blocked') AND t.present=1 ORDER BY reports DESC,t.created DESC,t.id LIMIT ? OFFSET ?`,
    ...params,
  );
  const reports = await db.all<Dashboard['reports'][number]>(
    `SELECT r.id,r.track_id AS "trackId",r.message,t.title
    FROM reports r JOIN tracks t ON t.id=r.track_id ORDER BY r.created DESC,r.id LIMIT ? OFFSET ?`,
    ...params,
  );
  const logs = await db.all<Dashboard['logs'][number]>(
    `SELECT m.id,u.name,m.action,m.target,m.created,m.reason FROM moderation_log m
    JOIN users u ON u.id=m.user_id ORDER BY m.created DESC,m.id LIMIT ? OFFSET ?`,
    ...params,
  );
  const more = [users, releases, reports, logs].some((rows) => rows.length > size);
  return {
    users: users.slice(0, size),
    releases: releases.slice(0, size),
    reports: reports.slice(0, size),
    logs: logs.slice(0, size),
    more,
    page,
  };
}
export async function admin(ctx: Context) {
  const user = authorize(ctx);
  if (user.role !== 'admin') fail('Доступ только для модератора.', 403);
  if (ctx.method === 'GET') return ctx.send(await overview(ctx));
  if (ctx.method !== 'POST') methodNotAllowed();
  const { target, action, reason } = await input(
    ctx,
    z.object({
      target: id,
      action: z.enum(['remove', 'restore', 'block', 'unblock', 'dismiss']),
      reason: text(300),
    }),
  );
  await ctx.db.transaction(async (tx) => {
    if (action === 'block' || action === 'unblock') {
      const changed = await tx.run(
        "UPDATE users SET blocked=? WHERE id=? AND role<>'admin'",
        Number(action === 'block'),
        target,
      );
      if (!changed) fail('Аккаунт недоступен для этого действия.', 409);
      if (action === 'block') await tx.run('DELETE FROM sessions WHERE user_id=?', target);
    } else if (action === 'dismiss') {
      if (!(await tx.run('DELETE FROM reports WHERE id=?', target))) fail('Жалоба не найдена.', 404);
    } else {
      const item = found(
        await tx.get<{ state: string; imported: number }>(
          'SELECT state,imported FROM tracks WHERE id=?',
          target,
        ),
      );
      if (item.state !== (action === 'remove' ? 'published' : 'blocked'))
        fail('Статус изменился. Обнови список.', 409);
      const status = action === 'remove' ? 'blocked' : item.imported ? 'published' : 'draft';
      await tx.run(
        'UPDATE tracks SET state=?,reason=? WHERE id=?',
        status,
        status === 'blocked' ? reason : '',
        target,
      );
      await tx.run('DELETE FROM reports WHERE track_id=?', target);
    }
    await tx.run(
      'INSERT INTO moderation_log(id,user_id,action,target,reason,created) VALUES(?,?,?,?,?,?)',
      randomUUID(),
      user.id,
      action,
      target,
      reason,
      Date.now(),
    );
  });
  ctx.send({ ok: true });
}
