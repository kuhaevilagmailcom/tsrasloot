"""Promotions, wagering and support stored in the shared ledger."""
import json
import re
import sqlite3
import time
from contextlib import closing
import database

SCHEMA = """
CREATE TABLE IF NOT EXISTS promo_codes(code TEXT PRIMARY KEY,kind TEXT NOT NULL,value INTEGER NOT NULL,cap INTEGER NOT NULL,wager INTEGER NOT NULL,expires INTEGER NOT NULL,quota INTEGER NOT NULL,enabled INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS promo_activations(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL,code TEXT NOT NULL,state TEXT NOT NULL,bonus INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,UNIQUE(user_id,code));
CREATE UNIQUE INDEX IF NOT EXISTS promo_pending ON promo_activations(user_id) WHERE state='pending';
CREATE TABLE IF NOT EXISTS promo_wager_requirements(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL,total INTEGER NOT NULL,remaining INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS promo_wager_events(event TEXT PRIMARY KEY,user_id INTEGER NOT NULL,amount INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS support_tickets(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL,payment TEXT,status TEXT NOT NULL DEFAULT 'open',created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS support_messages(id INTEGER PRIMARY KEY,ticket_id INTEGER NOT NULL,actor INTEGER NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS service_audit(id INTEGER PRIMARY KEY,actor INTEGER NOT NULL,action TEXT NOT NULL,details TEXT NOT NULL,created INTEGER NOT NULL);
"""
def connection():
    db=sqlite3.connect(database.DB_NAME,timeout=30)
    db.row_factory=sqlite3.Row
    return db

def init():
    with closing(connection()) as db, db:
        db.executescript(SCHEMA)

def audit(db, actor, action, details):
    db.execute("INSERT INTO service_audit(actor,action,details,created) VALUES(?,?,?,?)",(actor,action,json.dumps(details,ensure_ascii=False),int(time.time())))

def create_code(actor,b):
    code=str(b.get('code','')).strip().upper()
    if not re.fullmatch(r'[A-Z0-9_-]{3,32}',code): raise ValueError('Код: 3–32 латинские буквы, цифры, _ или -')
    kind=b.get('kind')
    if kind not in ('fixed','deposit'): raise ValueError('Тип: fixed или deposit')
    values=[b.get(k) for k in ('value','cap','wager','expires','quota')]
    if any(type(x) is not int for x in values): raise ValueError('Параметры должны быть целыми числами')
    value,cap,wager,expires,quota=values
    if not (1<=value<=1000000 and 1<=cap<=1000000 and 0<=wager<=1000 and expires>time.time() and 1<=quota<=1000000): raise ValueError('Проверьте параметры')
    if kind=='deposit' and value>100: raise ValueError('Процент до 100')
    with closing(connection()) as db,db:
        db.execute('INSERT INTO promo_codes(code,kind,value,cap,wager,expires,quota) VALUES(?,?,?,?,?,?,?)',(code,kind,*values))
        audit(db,actor,'promo_created',b)

def preview(db,uid,code):
    row=db.execute('SELECT * FROM promo_codes WHERE code=?',(str(code).strip().upper(),)).fetchone()
    if not row: raise ValueError('Промокод не найден')
    if not row['enabled']: raise ValueError('Промокод отключён')
    if row['expires']<=time.time(): raise ValueError('Срок промокода истёк')
    if db.execute('SELECT 1 FROM promo_activations WHERE user_id=? AND code=?',(uid,row['code'])).fetchone(): raise ValueError('Промокод уже использован')
    if db.execute('SELECT COUNT(*) FROM promo_activations WHERE code=?',(row['code'],)).fetchone()[0]>=row['quota']: raise ValueError('Лимит активаций исчерпан')
    return dict(row)

def award(db,activation,uid,bonus,wager):
    db.execute("UPDATE users SET balance=balance+? WHERE user_id=?",(bonus,uid))
    db.execute("UPDATE promo_activations SET state='credited',bonus=? WHERE id=?",(bonus,activation))
    db.execute('INSERT INTO promo_wager_requirements(id,user_id,total,remaining) VALUES(?,?,?,?)',(activation,uid,bonus*wager,bonus*wager))

def activate(uid,code):
    with closing(connection()) as db,db:
        db.execute('BEGIN IMMEDIATE')
        p=preview(db,uid,code)
        db.execute('INSERT OR IGNORE INTO users(user_id,balance) VALUES(?,0)',(uid,))
        if p['kind']=='deposit' and db.execute("SELECT 1 FROM promo_activations WHERE user_id=? AND state='pending'",(uid,)).fetchone():
            raise ValueError('Уже есть промокод на следующее пополнение')
        cursor=db.execute('INSERT INTO promo_activations(user_id,code,state,created) VALUES(?,?,?,?)',(uid,p['code'],'pending',int(time.time())))
        if p['kind']=='fixed': award(db,cursor.lastrowid,uid,p['value'],p['wager'])
        audit(db,uid,'promo_activated',{'code':p['code']})
        return p

async def deposit_bonus(db,uid,amount):
    cursor=await db.execute("SELECT a.id,p.value,p.cap,p.wager FROM promo_activations a JOIN promo_codes p USING(code) WHERE a.user_id=? AND a.state='pending'",(uid,))
    row=await cursor.fetchone()
    if not row: return
    aid,value,cap,wager=row
    bonus=min(cap,amount*value//100)
    await db.execute("UPDATE users SET balance=balance+? WHERE user_id=?",(bonus,uid))
    await db.execute("UPDATE promo_activations SET state='credited',bonus=? WHERE id=?",(bonus,aid))
    await db.execute('INSERT INTO promo_wager_requirements VALUES(?,?,?,?)',(aid,uid,bonus*wager,bonus*wager))

def wager(db,uid,amount,event):
    if not db.execute('INSERT OR IGNORE INTO promo_wager_events VALUES(?,?,?)',(event,uid,amount)).rowcount: return
    remaining=amount
    for row in db.execute('SELECT id,remaining FROM promo_wager_requirements WHERE user_id=? AND remaining>0 ORDER BY id',(uid,)).fetchall():
        used=min(remaining,row['remaining'])
        db.execute('UPDATE promo_wager_requirements SET remaining=remaining-? WHERE id=?',(used,row['id']))
        remaining-=used
        if not remaining: break

def profile(uid):
    with closing(connection()) as db:
        balance=db.execute('SELECT balance FROM users WHERE user_id=?',(uid,)).fetchone()
        req=db.execute('SELECT COALESCE(SUM(total),0),COALESCE(SUM(remaining),0) FROM promo_wager_requirements WHERE user_id=?',(uid,)).fetchone()
        reserved=db.execute("SELECT COALESCE(SUM(amount),0) FROM wallet_withdrawal_requests WHERE user_id=? AND status IN ('pending','processing')",(uid,)).fetchone()[0]
        return dict(balance=balance[0] if balance else 0,total=req[0],remaining=req[1],reserved=reserved)

def ticket(uid,body,payment=None):
    if not isinstance(body,str) or not 1<=len(body.strip())<=2000: raise ValueError('Опишите проблему, до 2000 символов')
    with closing(connection()) as db,db:
        db.execute('BEGIN IMMEDIATE')
        if payment and not db.execute('SELECT 1 FROM deposit_orders WHERE payload=? AND user_id=?',(payment,uid)).fetchone(): raise ValueError('Платёж не найден')
        tid=db.execute('INSERT INTO support_tickets(user_id,payment,created) VALUES(?,?,?)',(uid,payment,int(time.time()))).lastrowid
        db.execute('INSERT INTO support_messages(ticket_id,actor,body,created) VALUES(?,?,?,?)',(tid,uid,body,int(time.time())))
        return tid

def records(uid,kind,page=0):
    queries={
      'payments':("SELECT payload AS id,amount,CASE paid WHEN 1 THEN 'paid' ELSE 'pending' END AS status FROM deposit_orders WHERE user_id=? ORDER BY rowid DESC",(uid,)),
      'withdrawals':('SELECT * FROM wallet_withdrawal_requests WHERE user_id=? ORDER BY id DESC',(uid,)),
      'support':("SELECT t.*, (SELECT body FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.id DESC LIMIT 1) AS message FROM support_tickets t WHERE user_id=? ORDER BY id DESC",(uid,)),
      'promos':('SELECT * FROM promo_activations WHERE user_id=? ORDER BY id DESC',(uid,)),
      'games':("SELECT id,game,bet,payout,created FROM (SELECT id,game,bet,payout,created FROM practice_games WHERE uid=? UNION ALL SELECT id,game_type,bet_amount,win_amount,CAST(strftime('%s',game_date) AS INTEGER) FROM games WHERE user_id=?) ORDER BY created DESC",(uid,uid))}
    if kind not in queries: raise ValueError('Неизвестный раздел')
    sql,args=queries[kind]
    with closing(connection()) as db:
        return [dict(r) for r in db.execute(sql+' LIMIT 15 OFFSET ?',(*args,max(0,int(page))*15))]
