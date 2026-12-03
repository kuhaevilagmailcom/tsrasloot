"""Single-use, user-bound replay buttons."""
import secrets
import aiosqlite
import database

async def create(uid,chat_id,game,bet):
    token=secrets.token_hex(12)
    async with aiosqlite.connect(database.DB_NAME) as db:
        await db.execute('INSERT INTO bot_replays(token,user_id,chat_id,game,bet) VALUES(?,?,?,?,?)',(token,uid,chat_id,game,bet))
        await db.commit()
    return token

async def read(token,uid,chat_id):
    async with aiosqlite.connect(database.DB_NAME) as db:
        db.row_factory=aiosqlite.Row
        row=await (await db.execute('SELECT * FROM bot_replays WHERE token=? AND user_id=? AND chat_id=? AND used=0',(token,uid,chat_id))).fetchone()
        return dict(row) if row else None

async def debit(token,uid,chat_id,game,bet):
    async with aiosqlite.connect(database.DB_NAME,timeout=30) as db:
        await db.execute('BEGIN IMMEDIATE')
        cursor=await db.execute('UPDATE bot_replays SET used=1 WHERE token=? AND user_id=? AND chat_id=? AND game=? AND bet=? AND used=0',(token,uid,chat_id,game,bet))
        if cursor.rowcount!=1:return False
        cursor=await db.execute('UPDATE users SET balance=balance-? WHERE user_id=? AND balance>=?',(bet,uid,bet))
        if cursor.rowcount!=1:
            await db.rollback()
            return False
        await db.commit()
        return True
