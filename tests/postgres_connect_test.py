import importlib.util
from pathlib import Path
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location('connect_postgres', Path(__file__).resolve().parents[1] / 'scripts/postgres/connect-postgres.py')
connect = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(connect)


class ConnectionConfigTests(unittest.TestCase):
    def test_enabling_postgres_preserves_other_settings_and_original_backup(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / '.env'
            original = '# local settings\nDATABASE_DRIVER=sqlite\nAPI_PORT=3002\nOTHER_SECRET=keep-this\n'
            path.write_text(original)
            connect.enable_postgres(path)
            content = path.read_text()
            self.assertIn('DATABASE_DRIVER=postgres', content)
            self.assertIn('API_PORT=3002', content)
            self.assertIn('OTHER_SECRET=keep-this', content)
            self.assertNotIn('DATABASE_DRIVER=sqlite', content)
            backup = path.with_name('.env.pre-postgres.local')
            self.assertEqual(backup.read_text(), original)
            connect.enable_postgres(path)
            self.assertEqual(path.read_text(), content)
            self.assertEqual(backup.read_text(), original)

    def test_missing_env_is_created_after_a_successful_setup(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / '.env'
            connect.enable_postgres(path)
            self.assertEqual(path.read_text(), 'DATABASE_DRIVER=postgres\n')
            self.assertFalse(path.with_name('.env.pre-postgres.local').exists())

    def test_existing_temporary_file_is_not_overwritten_or_deleted(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / '.env'
            temporary = path.with_name('.env.connect-postgres.tmp')
            temporary.write_text('existing content')
            with self.assertRaises(FileExistsError):
                connect.enable_postgres(path)
            self.assertEqual(temporary.read_text(), 'existing content')
            self.assertFalse(path.exists())
