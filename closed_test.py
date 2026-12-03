"""Opt-in closed Mini App with one non-redeemable balance and no payment or payout handlers."""
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from urllib.parse import urlparse
import aiosqlite
from aiohttp import web
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, WebAppInfo
from telegram.ext import Application, CommandHandler, PreCheckoutQueryHandler
import advance
import database
from config import ADMIN_IDS, TELEGRAM_TOKEN
from webapp import authenticate, stop

async def prepare_database(path):
    path=Path(path).resolve()
    if path == Path(database.DB_NAME).resolve():
        raise ValueError("LOOT_TEST_DB_PATH must be different from DB_PATH")
    path.parent.mkdir(parents=True,exist_ok=True)
    with closing(sqlite3.connect(path)) as db, db:
        tables={r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")}
        if tables and "loot_closed_environment" not in tables:
            raise ValueError("Refusing to use an existing non-test database")
        if not tables:
            db.execute("CREATE TABLE loot_closed_environment(mode TEXT PRIMARY KEY CHECK(mode='nonredeemable-v1'))")
            db.execute("INSERT INTO loot_closed_environment VALUES('nonredeemable-v1')")
        if db.execute("SELECT mode FROM loot_closed_environment").fetchall()!=[("nonredeemable-v1",)]:
            raise ValueError("Invalid closed environment marker")
    database.DB_NAME=str(path)
    await database.init_db()
    with closing(sqlite3.connect(path,timeout=10)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("CREATE TABLE IF NOT EXISTS closed_welcome_grants(user_id INTEGER PRIMARY KEY)")
        db.execute("UPDATE users SET balance=MAX(COALESCE(balance,0),?) WHERE NOT EXISTS (SELECT 1 FROM closed_welcome_grants g WHERE g.user_id=users.user_id)",(advance.WELCOME_BALANCE,))
        db.execute("INSERT OR IGNORE INTO closed_welcome_grants(user_id) SELECT user_id FROM users")
    return path

async def ensure_user(uid):
    with closing(sqlite3.connect(database.DB_NAME,timeout=10)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        advance.ensure_closed_balance(db,uid)

async def start(application, path, *, admins=ADMIN_IDS, auth=authenticate, clock=None):
    path=await prepare_database(path)
    kwargs={} if clock is None else {"clock":clock}
    engine=advance.Engine(path,auth,application.bot,admins,False,practice=True,shared_wallet=True,**kwargs)
    app=web.Application(client_max_size=16*1024)
    advance.register(app,engine)
    async def health(request):
        return web.json_response({"status":"ok","closed_environment":True,"payments":False,"withdrawals":False})
    app.router.add_get("/healthz",health)
    runner=web.AppRunner(app)
    await runner.setup()
    await web.TCPSite(runner,"0.0.0.0",int(os.getenv("PORT","3000"))).start()
    application.bot_data["web_runner"]=runner
    application.bot_data["advance_engine"]=engine

def private_admin(update):
    return bool(update.effective_user and update.effective_chat and update.effective_chat.type=="private" and update.effective_user.id in ADMIN_IDS)

DEFAULT_MINI_APP_LINK = "https://t.me/lootstarssbot/lootstars"

def mini_app_link():
    for url in (os.getenv("LOOT_TEST_MINI_APP_URL"),os.getenv("MINI_APP_LINK"),DEFAULT_MINI_APP_LINK):
        if not url: continue
        url=url.strip()
        parsed=urlparse(url)
        if parsed.scheme=="https" and parsed.hostname:
            return url
    return DEFAULT_MINI_APP_LINK

def mini_app_keyboard(url=None):
    url=url or mini_app_link()
    if urlparse(url).hostname.lower() in {"t.me","telegram.me","telegram.dog"}:
        button=InlineKeyboardButton("Открыть Mini App",url=url)
    else:
        button=InlineKeyboardButton("Открыть Mini App",web_app=WebAppInfo(url=url))
    return InlineKeyboardMarkup([[button]])

async def home(update,context):
    if not update.effective_user or not update.effective_chat or update.effective_chat.type!="private": return
    uid=update.effective_user.id
    await ensure_user(uid)
    value=await database.get_user_balance(uid)
    url=context.application.bot_data.get("mini_app_url")
    keyboard=mini_app_keyboard(url)
    await update.effective_message.reply_text(f"Баланс: {value}\nИгровые очки без денежной стоимости. Пополнение за деньги, вывод и реальные подарки отключены.",reply_markup=keyboard)

async def grant(update,context):
    if not private_admin(update): return
    uid=update.effective_user.id
    args=context.args or []
    try:
        if len(args)!=2 or int(args[0])!=uid: raise ValueError()
        amount=int(args[1])
        if not 1<=amount<=1_000_000: raise ValueError()
    except (ValueError,TypeError):
        await update.effective_message.reply_text("Использование: /grantstars СВОЙ_ID СУММА (1–1000000).")
        return
    await ensure_user(uid)
    result=await database.admin_adjust_balance(uid,uid,amount,update.update_id)
    await update.effective_message.reply_text(f"Баланс: {result}. Это внутренние очки без денежной стоимости.")

async def reject_payment(update,context):
    await update.pre_checkout_query.answer(ok=False,error_message="Оплата отключена.")

async def no_withdraw(update,context):
    if private_admin(update):
        await update.effective_message.reply_text("Вывод и выдача реальных подарков отключены.")

def run():
    # Never point the closed ledger at the legacy production database.
    path=os.getenv("LOOT_TEST_DB_PATH") or (database.DB_NAME + ".closed.sqlite3")
    url=mini_app_link()
    async def post_init(application):
        application.bot_data["mini_app_url"]=url
        await start(application,path)
    app=Application.builder().token(TELEGRAM_TOKEN).post_init(post_init).post_shutdown(stop).build()
    app.add_handler(CommandHandler(["start","balance"],home))
    app.add_handler(CommandHandler("grantstars",grant))
    app.add_handler(CommandHandler(["withdraw","deposit","sendgift"],no_withdraw))
    app.add_handler(PreCheckoutQueryHandler(reject_payment))
    app.run_polling()
