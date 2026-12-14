import { openDatabase } from '../apps/api/db/application.ts';
const email = process.argv[2]?.trim().toLowerCase();
if (!email || !email.includes('@')) throw new Error('npm run admin -- email');
const db = await openDatabase(
  process.env.APP_DATABASE_PATH || '.data/tonik-v2.sqlite',
  process.env.APP_DATABASE_URL,
);
try {
  await db.transaction(async (tx) => {
    const user = await tx.get<{ id: string }>('SELECT id FROM users WHERE email=? AND blocked=0', email);
    if (!user) throw new Error('Сначала зарегистрируй активный аккаунт.');
    await tx.run("UPDATE users SET role='admin' WHERE id=?", user.id);
    await tx.run('DELETE FROM sessions WHERE user_id=?', user.id);
    await tx.run(
      'INSERT INTO moderation_log(id,user_id,action,target,reason,created) VALUES(?,?,?,?,?,?)',
      crypto.randomUUID(),
      user.id,
      'promote',
      user.id,
      'Назначение через локальную консоль',
      Date.now(),
    );
  });
  console.log('Роль назначена. Войди в аккаунт заново.');
} finally {
  await db.close();
}
