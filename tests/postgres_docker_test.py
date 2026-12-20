from contextlib import redirect_stdout
import importlib.util
import io
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import MagicMock, patch

SPEC = importlib.util.spec_from_file_location('postgres_docker', Path(__file__).resolve().parents[1] / 'scripts/postgres/check-postgres-docker.py')
checker = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(checker)


class DockerCheckTests(unittest.TestCase):
    def scenario(self, tables, extension=True, healthy=True):
        calls = []
        secret = 'test-only-secret-not-for-output'
        def run(_self, command, sql=None):
            calls.append((command, sql))
            if 'config' in command:
                return json.dumps({'services': {'postgres': {
                    'image': 'postgres:17-alpine', 'environment': {'POSTGRES_USER': 'dev_user', 'POSTGRES_DB': 'tonik_db', 'POSTGRES_PASSWORD': secret},
                    'ports': [{'target': 5432, 'published': '5432'}],
                    'volumes': [{'type': 'volume', 'target': '/var/lib/postgresql/data'}],
                }}})
            if 'ps' in command: return 'fake-container'
            if 'inspect' in command: return json.dumps({'Running': True, 'Health': {'Status': 'healthy' if healthy else 'unhealthy'}})
            if sql and 'json_build_object' in sql:
                return json.dumps({'database': 'tonik_db', 'version': '17.0', 'version_number': 170000, 'encoding': 'UTF8', 'user': 'dev_user', 'superuser': True, 'pg_trgm': extension, 'tables': tables})
            if sql and 'CREATE TEMP TABLE' in sql:
                self.assertIn('ROLLBACK;', sql)
                return 't'
            self.fail('Unexpected command')
        output = io.StringIO()
        with patch.object(sys, 'argv', ['check-postgres-docker.py']), \
             patch.object(checker.shutil, 'which', return_value='/bin/docker'), \
             patch.object(checker.Checker, 'run', run), \
             patch.object(checker.socket, 'create_connection', return_value=MagicMock()), \
             redirect_stdout(output):
            result = checker.main()
        self.assertNotIn(secret, output.getvalue())
        for command, sql in calls:
            self.assertNotIn(secret, ' '.join(command))
            if sql: self.assertNotIn(secret, sql)
        return result, output.getvalue()

    def test_running_database_without_app_schema_is_incomplete(self):
        result, output = self.scenario([])
        self.assertEqual(result, 2)
        self.assertIn('отсутствуют таблицы', output)

    def test_tables_without_search_extension_are_incomplete(self):
        result, output = self.scenario(['tracks', 'import_jobs', 'schema_migrations'], extension=False)
        self.assertEqual(result, 2)
        self.assertIn('не установлено', output)

    def test_complete_structure_is_reported_without_claiming_role_verification(self):
        result, output = self.scenario(['tracks', 'import_jobs', 'schema_migrations'])
        self.assertEqual(result, 0)
        self.assertIn('setup-postgres.py --check', output)

    def test_unhealthy_container_is_rejected(self):
        with self.assertRaises(checker.CheckError):
            self.scenario([], healthy=False)
