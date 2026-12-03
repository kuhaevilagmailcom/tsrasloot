import asyncio
import logging
import os
import sqlite3
import time
from contextlib import closing
from pathlib import Path
import database

logger=logging.getLogger(__name__)
def snapshot():
    directory=os.getenv('BACKUP_DIR')
    if not directory:raise ValueError('Укажите BACKUP_DIR на постоянном хранилище')
    directory=Path(directory).resolve();directory.mkdir(parents=True,exist_ok=True)
    target=directory/f"lootstars-{time.time_ns()}.sqlite3"
    try:
        with closing(sqlite3.connect(Path(database.DB_NAME).resolve().as_uri()+'?mode=ro',uri=True)) as source:
            with closing(sqlite3.connect(target)) as destination:
                source.backup(destination)
                if destination.execute('PRAGMA integrity_check').fetchone()[0]!='ok':raise RuntimeError('Копия повреждена')
        target.chmod(0o600)
        keep=max(2,int(os.getenv('BACKUP_KEEP','14')))
        for old in sorted(directory.glob('lootstars-*.sqlite3'),key=lambda p:p.name,reverse=True)[keep:]:
            old.unlink()
        return target
    except Exception:
        target.unlink(missing_ok=True)
        raise

async def scheduled():
    while True:
        try:await asyncio.to_thread(snapshot)
        except Exception:logger.exception('Не удалось создать резервную копию')
        await asyncio.sleep(max(300,int(os.getenv('BACKUP_INTERVAL_SECONDS','21600'))))
