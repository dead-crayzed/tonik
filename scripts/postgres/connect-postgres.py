#!/usr/bin/env python3
"""Install the JS driver, verify both DB roles, then enable PostgreSQL in .env."""
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]


def enable_postgres(path):
    if path.is_symlink():
        raise RuntimeError('.env должен быть обычным файлом, а не символической ссылкой.')
    original = path.read_text(encoding='utf-8') if path.exists() else ''
    backup = path.with_name('.env.pre-postgres.local')
    if original and not backup.exists():
        with os.fdopen(os.open(backup, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w', encoding='utf-8') as output:
            output.write(original)
    lines = [line for line in original.splitlines() if not re.match(r'^\s*(?:export\s+)?DATABASE_DRIVER\s*=', line)]
    text = '\n'.join([*lines, 'DATABASE_DRIVER=postgres']) + '\n'
    # An exclusive temporary file + atomic replace avoids a partially written .env.
    temporary = path.with_name('.env.connect-postgres.tmp')
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(descriptor, 'w', encoding='utf-8') as output:
            output.write(text)
            output.flush()
            os.fsync(output.fileno())
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def main():
    if hasattr(os, 'geteuid') and os.geteuid() == 0:
        raise RuntimeError('Запусти без sudo: npm и сервер должны работать от твоего обычного пользователя.')
    if not shutil.which('node') or not shutil.which('npm'):
        raise RuntimeError('Нужны Node.js 22.18+ и npm. Проверь node --version и npm --version.')
    version = subprocess.run(['node', '--version'], capture_output=True, text=True, check=True).stdout.strip()
    match = re.fullmatch(r'v(\d+)\.(\d+)\.(\d+)', version)
    if not match or tuple(map(int, match.groups())) < (22, 18, 0):
        raise RuntimeError('Требуется Node.js 22.18 или новее.')
    if not (ROOT / '.env.postgres.local').is_file():
        raise RuntimeError('Сначала создай БД: нужен файл .env.postgres.local из setup-postgres.py.')
    driver = subprocess.run(['node', '--input-type=commonjs', '-e',
                             "require('pg'); process.exit(require('pg/package.json').version.startsWith('8.') ? 0 : 1)"],
                            cwd=ROOT, capture_output=True, text=True, check=False)
    if driver.returncode == 0:
        print(f'Node.js {version}. Драйвер pg 8 уже установлен; npm install пропущен.', flush=True)
    else:
        print(f'Node.js {version}. Установка pg и обновление package.json/package-lock.json…', flush=True)
        subprocess.run(['npm', 'install', 'pg@8'], cwd=ROOT, check=True)
    print('Проверка API и импортёра до изменения .env…', flush=True)
    command = ['node']
    if (ROOT / '.env').is_file():
        command.append('--env-file-if-exists=.env')
    command.append('scripts/postgres/check-postgres-connection.mjs')
    subprocess.run(command, cwd=ROOT, env={**os.environ, 'DATABASE_DRIVER': 'postgres'}, check=True)
    enable_postgres(ROOT / '.env')
    print('Готово: .env переключён на PostgreSQL. Существующие другие настройки сохранены.')
    print('Запуск: npm run dev. База пока может быть пустой — установка треков выполняется отдельно.')
    return 0


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except (RuntimeError, OSError, subprocess.CalledProcessError) as error:
        if isinstance(error, subprocess.CalledProcessError):
            print('Ошибка: установка или проверка подключения не завершилась. .env не переключён.', file=sys.stderr)
        else:
            print(f'Ошибка: {error}', file=sys.stderr)
        raise SystemExit(1)
