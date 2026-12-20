"""Wrapper tests; real SQL/privilege checks run on the user's server via --check."""
import argparse
from contextlib import redirect_stdout
import importlib.util
import io
import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location('postgres_setup', Path(__file__).resolve().parents[1] / 'scripts/postgres/setup-postgres.py')
setup = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(setup)


def options():
    return {'host': '127.0.0.1', 'port': 5432, 'admin': 'postgres', 'database': 'tonik',
            'owner': 'tonik_owner', 'api': 'tonik_api', 'importer': 'tonik_importer', 'sslmode': 'prefer'}


def installed_metadata():
    return {'version': 170000, 'superuser': True,
            'roles': [{'name': f'tonik_{kind}', 'marker': f'tonik-bootstrap:tonik:{kind}',
                       'login': kind != 'owner', 'elevated': False, 'memberships': 0}
                      for kind in ['owner', 'api', 'importer']],
            'database': {'owner': 'tonik_owner', 'encoding': 'UTF8', 'marker': 'tonik-bootstrap:tonik'}}


class SetupTests(unittest.TestCase):
    def test_names_cannot_become_sql_or_psql_commands(self):
        for value in ['Tonik', 'one;DROP DATABASE postgres;', "x'", 'x\ny', 'x' * 41, '123', 'a/b']:
            with self.assertRaises(argparse.ArgumentTypeError):
                setup.identifier(value)
        self.assertEqual(setup.identifier('tonik_dev2'), 'tonik_dev2')

    def test_credentials_roundtrip_special_characters_and_preserve_permissions(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'connection.env'
            passwords = {'tonik_api': "a'@:/%# space_unicode_я", 'tonik_importer': 'different_secure_password'}
            setup.write_credentials(path, options(), passwords)
            self.assertEqual(setup.read_credentials(path, options()), passwords)
            self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600)
            with self.assertRaises(FileExistsError):
                setup.write_credentials(path, options(), passwords)
            changed = {**options(), 'database': 'other'}
            with self.assertRaises(setup.SetupError):
                setup.read_credentials(path, changed)
            path.chmod(0o644)
            with self.assertRaises(setup.SetupError):
                setup.read_credentials(path, options())

    def test_collisions_elevated_roles_and_missing_recovery_file_are_rejected(self):
        setup.validate_existing(installed_metadata(), options(), True)
        for changed in ['file', 'marker', 'owner', 'membership', 'superuser']:
            metadata = installed_metadata()
            saved = True
            if changed == 'file': saved = False
            if changed == 'marker': metadata['roles'][0]['marker'] = 'another-app'
            if changed == 'owner': metadata['database']['owner'] = 'postgres'
            if changed == 'membership': metadata['roles'][1]['memberships'] = 1
            if changed == 'superuser': metadata['roles'][1]['elevated'] = True
            with self.assertRaises(setup.SetupError):
                setup.validate_existing(metadata, options(), saved)

    def test_psql_receives_password_only_in_environment_and_redacts_failures(self):
        psql = setup.Psql(options())
        psql.admin_password = 'admin-secret-123456789'
        psql.passwords = ['application-secret-123456789']
        failed = subprocess.CompletedProcess([], 1, '', 'failed admin-secret-123456789 application-secret-123456789')
        with patch.object(setup.subprocess, 'run', return_value=failed) as run:
            with self.assertRaises(setup.SetupError) as caught:
                psql.run('postgres', query='SELECT 1')
        command = run.call_args.args[0]
        self.assertNotIn(psql.admin_password, ' '.join(command))
        self.assertEqual(run.call_args.kwargs['env']['PGPASSWORD'], psql.admin_password)
        self.assertNotIn('secret', str(caught.exception))
        self.assertEqual(run.call_args.kwargs['input'], 'SELECT 1')

    def test_repeated_setup_reuses_credentials_and_check_skips_mutations(self):
        state = {'installed': False, 'files': []}
        def fake_run(_self, database, *, query=None, file=None, user=None, password=None, variables=None):
            if query and 'json_build_object' in query:
                metadata = installed_metadata() if state['installed'] else {'version': 170000, 'superuser': True, 'roles': [], 'database': None}
                return json.dumps(metadata)
            if file:
                state['files'].append(file.name)
                if file.name == 'bootstrap.sql': state['installed'] = True
                if file.name == 'verify.sql': return 'OK: verified'
                return ''
            if user:
                self.assertGreaterEqual(len(password), 16)
                return user + ('\non' if user == 'tonik_api' else '\noff')
            self.fail('Unexpected psql call')
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'connection.env'
            arguments = ['--env-file', str(path)]
            with patch.object(setup.shutil, 'which', return_value='/bin/psql'), \
                 patch.object(setup.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, 'psql (PostgreSQL) 17.0', '')), \
                 patch.object(setup.Psql, 'run', fake_run), \
                 patch.object(setup.sys.stdin, 'isatty', return_value=False), \
                 redirect_stdout(io.StringIO()) as output:
                self.assertEqual(setup.main(arguments), 0)
                original = path.read_text()
                self.assertEqual(setup.main(arguments), 0)
                self.assertEqual(path.read_text(), original)
                state['files'].clear()
                self.assertEqual(setup.main([*arguments, '--check']), 0)
                self.assertEqual(state['files'], ['verify.sql'])
            credentials = setup.read_credentials(path, options())
            for password in credentials.values():
                self.assertNotIn(password, output.getvalue())


class DockerSetupTests(unittest.TestCase):
    def test_sql_includes_are_inlined_and_outside_paths_rejected(self):
        migration = setup.expand_sql(setup.SQL / 'migrate.sql')
        self.assertIn('CREATE TABLE public.tracks', migration)
        self.assertNotIn('\\ir migrations/', migration)
        adoption = setup.expand_sql(setup.SQL / 'adopt-empty.sql')
        self.assertIn('safe_to_initialize', adoption)
        with self.assertRaises(setup.SetupError):
            setup.expand_sql(setup.ROOT / 'package.json')

    def test_docker_transport_forwards_secret_names_without_values_in_argv(self):
        psql = setup.Psql({**options(), 'docker_service': 'postgres'})
        password = 'secure_generated_password_12345'
        with patch.object(setup.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, 'ok', '')) as run:
            psql.run('tonik', user='tonik_api', password=password, variables={'TONIK_API_PASSWORD': password}, file=setup.SQL / 'migrate.sql')
        args = run.call_args.args[0]
        self.assertEqual(args[:4], ['docker', 'compose', 'exec', '-T'])
        self.assertNotIn(password, ' '.join(args))
        self.assertIn('PGPASSWORD', args)
        self.assertEqual(run.call_args.kwargs['env']['PGPASSWORD'], password)
        self.assertEqual(run.call_args.kwargs['env']['TONIK_API_PASSWORD'], password)
        self.assertIn('CREATE TABLE public.tracks', run.call_args.kwargs['input'])

    def test_existing_docker_db_requires_explicit_empty_adoption(self):
        opts = {**options(), 'admin': 'dev_user'}
        metadata = {'version': 170000, 'superuser': True, 'roles': [],
                    'database': {'owner': 'dev_user', 'encoding': 'UTF8', 'marker': None}}
        with self.assertRaises(setup.SetupError):
            setup.validate_existing(metadata, opts, False)
        setup.validate_existing(metadata, opts, False, adopt_empty=True)
        metadata['database']['marker'] = 'another-application'
        with self.assertRaises(setup.SetupError):
            setup.validate_existing(metadata, opts, False, adopt_empty=True)

    def test_empty_database_check_precedes_all_mutations(self):
        metadata = {'version': 170000, 'superuser': True, 'roles': [],
                    'database': {'owner': 'dev_user', 'encoding': 'UTF8', 'marker': None}}
        events = []
        def process(command, **_kwargs):
            if 'config' in command:
                return subprocess.CompletedProcess([], 0, json.dumps({'services': {'postgres': {'environment': {'POSTGRES_USER': 'dev_user', 'POSTGRES_DB': 'tonik', 'POSTGRES_PASSWORD': 'admin-secret'}}}}), '')
            return subprocess.CompletedProcess([], 0, 'psql (PostgreSQL) 17.12', '')
        def run(_self, database, *, query=None, file=None, **_kwargs):
            if query: return json.dumps(metadata)
            events.append(file.name)
            if file.name == 'check-empty.sql': raise setup.SetupError('Database not empty')
            self.fail('Mutation reached before empty check')
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'secrets.env'
            with patch.object(setup.shutil, 'which', return_value='/bin/docker'), \
                 patch.object(setup.subprocess, 'run', process), \
                 patch.object(setup.Psql, 'run', run):
                with self.assertRaises(setup.SetupError):
                    setup.main(['--docker', '--adopt-empty', '--env-file', str(path)])
            self.assertEqual(events, ['check-empty.sql'])
            self.assertFalse(path.exists())


if __name__ == '__main__':
    unittest.main()
