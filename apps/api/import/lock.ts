import { open, readFile, unlink, mkdir, rmdir } from 'node:fs/promises';

// A stale PID file from an interrupted legacy importer may be removed only
// after confirming that the recorded local process no longer exists.
export async function acquireImportLock(path: string) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const file = await open(path, 'wx');
      await file.writeFile(String(process.pid));
      return file;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || attempt) throw error;
      const reaping = `${path}.reaping`;
      try {
        await mkdir(reaping);
      } catch (cause) {
        throw new Error('Другой процесс проверяет import.lock; повтори запуск позже.', { cause });
      }
      try {
        const raw = (await readFile(path, 'utf8')).trim();
        if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw)))
          throw new Error('Некорректный import.lock. Проверь его вручную; файл не удалён.', { cause: error });
        try {
          process.kill(Number(raw), 0);
        } catch (check) {
          if ((check as NodeJS.ErrnoException).code !== 'ESRCH')
            throw new Error('Не удалось безопасно проверить работающий импортёр.', { cause: check });
          await unlink(path);
          continue;
        }
        throw new Error(
          'Импортёр с указанным PID ещё работает. Сначала останови его; import.lock не удалён.',
          { cause: error },
        );
      } finally {
        await rmdir(reaping);
      }
    }
  }
  throw new Error('Не удалось получить блокировку импортёра.');
}
