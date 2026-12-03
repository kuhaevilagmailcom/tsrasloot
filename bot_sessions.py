"""JSON-only account sessions; no executable serialization."""
import json
import time
from functools import wraps
import asyncio
from collections import defaultdict
import sqlite3
import player_services as service
from telegram.ext import ApplicationHandlerStop

LOCKS=defaultdict(asyncio.Lock)
KEYS=('account_flow','account_confirm','account_filters','account_list','account_rows','account_detail','ticket_payments','account_view')
TTL=86400

def init():
    with service.closing(service.connection()) as db,db:
        db.execute("""CREATE TABLE IF NOT EXISTS bot_account_sessions (
            user_id INTEGER PRIMARY KEY, body TEXT NOT NULL, updated INTEGER NOT NULL)""")

def read(uid):
    with service.closing(service.connection()) as db:
        row=db.execute('SELECT body,updated FROM bot_account_sessions WHERE user_id=?',(uid,)).fetchone()
        if not row or row['updated']<time.time()-TTL:return {}
        return json.loads(row['body'])

def write(uid,data):
    value={key:data[key] for key in KEYS if key in data}
    with service.closing(service.connection()) as db,db:
        db.execute('INSERT INTO bot_account_sessions VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET body=excluded.body,updated=excluded.updated',
                   (uid,json.dumps(value,ensure_ascii=False),int(time.time())))

def persisted(handler):
    @wraps(handler)
    async def wrapped(update,context):
        if not update.effective_user or not update.effective_chat or update.effective_chat.type!='private':return
        uid=update.effective_user.id
        async with LOCKS[uid]:
            saved=await asyncio.to_thread(read,uid)
            for key in KEYS:context.user_data.pop(key,None)
            context.user_data.update(saved)
            try:
                return await handler(update,context)
            finally:
                await asyncio.to_thread(write,uid,context.user_data)
    return wrapped
