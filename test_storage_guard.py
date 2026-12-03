import asyncio
import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
import database
import database_guard
import backups

class StorageTests(unittest.IsolatedAsyncioTestCase):
    async def test_restart_and_missing_ledger(self):
        original=database.DB_NAME
        with tempfile.TemporaryDirectory() as directory:
            database.DB_NAME=str(Path(directory)/'ledger.db')
            try:
                await database.init_db()
                await database.add_user_if_not_exists(42,'player')
                await database.update_user_balance(42,739)
                await database.init_db()
                self.assertEqual(await database.get_user_balance(42),739)
                self.assertTrue(database_guard.marker_path(database.DB_NAME).exists())
                Path(database.DB_NAME).unlink()
                with self.assertRaises(RuntimeError):await database.init_db()
                self.assertFalse(Path(database.DB_NAME).exists())
            finally:database.DB_NAME=original

    async def test_backup_restore_preserves_balances(self):
        original=database.DB_NAME
        previous=os.environ.get('BACKUP_DIR')
        with tempfile.TemporaryDirectory() as directory:
            database.DB_NAME=str(Path(directory)/'ledger.db')
            os.environ['BACKUP_DIR']=str(Path(directory)/'backups')
            try:
                await database.init_db()
                await database.add_user_if_not_exists(42,'player')
                await database.update_user_balance(42,739)
                snapshot=await asyncio.to_thread(backups.snapshot)
                restored=Path(directory)/'restored.db'
                with closing(sqlite3.connect(snapshot)) as source,closing(sqlite3.connect(restored)) as dest:
                    source.backup(dest)
                    self.assertEqual(dest.execute('SELECT balance FROM users WHERE user_id=42').fetchone()[0],739)
                    self.assertEqual(dest.execute('PRAGMA integrity_check').fetchone()[0],'ok')
            finally:
                database.DB_NAME=original
                if previous is None:os.environ.pop('BACKUP_DIR',None)
                else:os.environ['BACKUP_DIR']=previous

if __name__=='__main__':unittest.main()
