#!/usr/bin/env python3
"""Verify the existing Compose PostgreSQL service. Does not create the app schema."""
import argparse
import json
from pathlib import Path
import shutil
import socket
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent


class CheckError(Exception):
    pass


class Checker:
    def __init__(self):
        self.secrets = []

    def run(self, arguments, sql=None):
        try:
            result = subprocess.run(arguments, cwd=ROOT, input=sql, text=True, encoding='utf-8',
                                    capture_output=True, timeout=30, check=False)
        except subprocess.TimeoutExpired as error:
            raise CheckError('Команда не ответила за 30 секунд.') from error
        if result.returncode:
            message = result.stderr.strip() or 'Команда завершилась с ошибкой.'
            for secret in self.secrets:
                if secret:
                    message = message.replace(secret, '[СКРЫТО]')
            raise CheckError(message)
        return result.stdout.strip()


def main():
    parser = argparse.ArgumentParser(description='Проверка PostgreSQL в Docker Compose без создания схемы Tonik.')
    parser.add_argument('--service', default='postgres')
    parser.add_argument('--database', help='По умолчанию POSTGRES_DB из Compose; можно проверить отдельную БД tonik.')
    args = parser.parse_args()
    if not shutil.which('docker'):
        raise CheckError('Не найден Docker CLI.')
    checker = Checker()
    config = json.loads(checker.run(['docker', 'compose', 'config', '--format', 'json']))
    service = config.get('services', {}).get(args.service)
    if not service:
        raise CheckError(f'Сервис {args.service} отсутствует в Compose.')
    environment = service.get('environment', {})
    checker.secrets = [str(value) for key, value in environment.items()
                       if value and any(word in key.upper() for word in ['PASSWORD', 'SECRET', 'TOKEN'])]
    database = args.database or environment.get('POSTGRES_DB') or environment.get('POSTGRES_USER') or 'postgres'
    print('OK: docker-compose.yml корректен.')
    ids = checker.run(['docker', 'compose', 'ps', '--all', '--quiet', args.service]).splitlines()
    if len(ids) != 1:
        raise CheckError('Ожидается один контейнер PostgreSQL. Проверь docker compose ps.')
    state = json.loads(checker.run(['docker', 'inspect', '--format', '{{json .State}}', ids[0]]))
    if not state.get('Running'):
        raise CheckError('Контейнер PostgreSQL не запущен.')
    if state.get('Health', {}).get('Status') == 'unhealthy':
        raise CheckError('Docker healthcheck сообщает unhealthy.')
    print('OK: контейнер запущен.')
    if not service.get('healthcheck'):
        print('ПРИМЕЧАНИЕ: healthcheck не настроен; готовность проверяется настоящим SQL-запросом ниже.')
    if not any(volume.get('target') == '/var/lib/postgresql/data' and volume.get('type') in ['volume', 'bind']
               for volume in service.get('volumes', [])):
        print('ПРИМЕЧАНИЕ: не найден постоянный том /var/lib/postgresql/data; проверь путь для версии своего образа.')
    ports = [port for port in service.get('ports', []) if port.get('target') == 5432 and port.get('published')]
    if not ports:
        raise CheckError('Порт PostgreSQL 5432 не опубликован на хосте.')
    binding = ports[0]
    host_ip = binding.get('host_ip', '0.0.0.0')
    host = '::1' if host_ip == '::' else '127.0.0.1' if host_ip == '0.0.0.0' else host_ip
    port = int(binding['published'])
    try:
        with socket.create_connection((host, port), timeout=5):
            pass
    except OSError as error:
        raise CheckError(f'Нет TCP-соединения с {host}:{port}: {error.strerror or error.errno}') from error
    print(f'OK: опубликованный TCP-порт {host}:{port} доступен.')
    if host_ip in ['0.0.0.0', '::']:
        print('ПРИМЕЧАНИЕ: порт опубликован на всех интерфейсах. Для локальной разработки можно использовать 127.0.0.1:5432:5432.')

    # Password stays inside the container; it never becomes a host command argument.
    # TCP inside the container also detects a stale POSTGRES_PASSWORD after volume reuse.
    shell = ('if [ -n "${POSTGRES_PASSWORD_FILE:-}" ]; then PGPASSWORD=$(cat "$POSTGRES_PASSWORD_FILE"); '
             'else PGPASSWORD="${POSTGRES_PASSWORD:-}"; fi; export PGPASSWORD; '
             'export PGCONNECT_TIMEOUT=5; '
             'exec psql -X -w --quiet --no-align --tuples-only --set=ON_ERROR_STOP=1 '
             '--host 127.0.0.1 --port 5432 --username "${POSTGRES_USER:-postgres}" --dbname "$1"')
    command = ['docker', 'compose', 'exec', '-T', args.service, 'sh', '-c', shell, 'tonik-postgres-check', database]
    metadata = json.loads(checker.run(command, """SELECT json_build_object(
      'database', current_database(), 'version', current_setting('server_version'),
      'version_number', current_setting('server_version_num')::integer,
      'encoding', current_setting('server_encoding'), 'user', current_user,
      'superuser', (SELECT rolsuper FROM pg_roles WHERE rolname = current_user),
      'pg_trgm', EXISTS(SELECT FROM pg_extension WHERE extname = 'pg_trgm'),
      'tables', COALESCE((SELECT json_agg(tablename ORDER BY tablename)
         FROM pg_tables WHERE schemaname = 'public'), '[]'::json));"""))
    if metadata['version_number'] < 150000 or metadata['encoding'] != 'UTF8':
        raise CheckError('Для Tonik нужны PostgreSQL 15+ и кодировка UTF8.')
    print(f"OK: SQL-подключение к {metadata['database']}; PostgreSQL {metadata['version']}; UTF8.")
    print(f"Роль подключения: {metadata['user']}; superuser={metadata['superuser']}.")
    result = checker.run(command, """BEGIN;
      SET LOCAL statement_timeout = '5s';
      CREATE TEMP TABLE tonik_docker_check (id integer PRIMARY KEY, title text NOT NULL);
      INSERT INTO tonik_docker_check VALUES (1, 'Тест музыки');
      UPDATE tonik_docker_check SET title = 'Кириллица работает' WHERE id = 1;
      SELECT count(*) = 1 FROM tonik_docker_check WHERE title = 'Кириллица работает';
      ROLLBACK;""")
    if result != 't':
        raise CheckError('Проверка записи/чтения не прошла.')
    print('OK: создание временной таблицы, INSERT, UPDATE, SELECT и кириллица. Выполнен ROLLBACK.')
    expected = {'tracks', 'import_jobs', 'schema_migrations'}
    missing = sorted(expected - set(metadata['tables']))
    if missing:
        print('НЕ ЗАВЕРШЕНО: в этой БД отсутствуют таблицы Tonik: ' + ', '.join(missing))
        print('PostgreSQL работает, но схема приложения в выбранной БД ещё не готова.')
        return 2
    if not metadata['pg_trgm']:
        print('НЕ ЗАВЕРШЕНО: таблицы есть, но расширение pg_trgm для поиска не установлено.')
        return 2
    print('OK: таблицы Tonik и расширение pg_trgm найдены.')
    print('Права специальных ролей и checksum миграции проверь setup-postgres.py --check с исходными параметрами подключения.')
    return 0


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except (CheckError, OSError, ValueError) as error:
        print(f'Ошибка проверки: {error}', file=sys.stderr)
        raise SystemExit(1)
