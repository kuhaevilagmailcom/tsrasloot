"""Detect a missing or damaged existing SQLite ledger before initialization."""
import json
import sqlite3
from contextlib import closing
from pathlib import Path

def marker_path(path):
    return Path(str(path)+'.identity.json')

def prepare(filename):
    path=Path(filename).resolve()
    marker=marker_path(path)
    if marker.exists():
        saved=json.loads(marker.read_text(encoding='utf-8'))
        if saved.get('database')!=path.name:
            raise RuntimeError('Database identity marker does not match the configured file')
        if not path.is_file() or path.stat().st_size==0:
            raise RuntimeError('Existing database is missing or empty. Restore the persistent volume or a verified backup before starting.')
    if path.exists() and path.stat().st_size:
        with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)) as db:
            if db.execute('PRAGMA quick_check').fetchone()[0]!='ok':
                raise RuntimeError('Database integrity check failed. Startup stopped to preserve the ledger.')
            if marker.exists() and not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'").fetchone():
                raise RuntimeError('The existing ledger has no users table. Restore the correct database.')
    else:
        path.parent.mkdir(parents=True,exist_ok=True)

def mark(filename):
    path=Path(filename).resolve()
    marker=marker_path(path)
    if marker.exists():return
    with marker.open('x',encoding='utf-8') as file:
        json.dump({'database':path.name,'format':1},file)
    marker.chmod(0o600)
