"""Durable withdrawal reservations in the bot's shared SQLite database."""
import time
import aiosqlite
import database


async def init():
    async with aiosqlite.connect(database.DB_NAME) as db:
        await db.execute("""CREATE TABLE IF NOT EXISTS wallet_withdrawal_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
            request_key TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0),
            method TEXT NOT NULL, details TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
            created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
            UNIQUE(user_id, request_key))""")
        await db.execute("""CREATE TABLE IF NOT EXISTS wallet_withdrawal_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL,
            actor_id INTEGER NOT NULL, action TEXT NOT NULL, created_at INTEGER NOT NULL)""")
        await db.commit()


async def create(user_id, request_key, amount, method, details):
    if (type(user_id) is not int or user_id < 1 or type(amount) is not int or
            not 100 <= amount < 2**63 or not isinstance(request_key, str) or
            not 8 <= len(request_key) <= 128 or not isinstance(method, str) or
            not 1 <= len(method) <= 50 or not isinstance(details, str) or not 1 <= len(details) <= 500):
        raise ValueError("Минимальный вывод 100 ⭐. Проверьте сумму и способ вывода")
    async with aiosqlite.connect(database.DB_NAME, timeout=30) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("BEGIN IMMEDIATE")
        existing = await (await db.execute(
            "SELECT * FROM wallet_withdrawal_requests WHERE user_id=? AND request_key=?", (user_id, request_key)
        )).fetchone()
        if existing:
            if (existing["amount"], existing["method"], existing["details"]) != (amount, method, details):
                raise ValueError("Запрос уже существует с другими параметрами")
            return dict(existing)
        table = await (await db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='promo_wager_requirements'"
        )).fetchone()
        if table:
            pending = await (await db.execute(
                "SELECT COALESCE(SUM(remaining),0) FROM promo_wager_requirements WHERE user_id=?", (user_id,)
            )).fetchone()
            if pending[0] > 0:
                raise ValueError("Сначала выполните отыгрыш")
        else:
            raise ValueError("Вывод временно недоступен")
        cursor = await db.execute(
            "UPDATE users SET balance=balance-? WHERE user_id=? AND balance>=?", (amount, user_id, amount)
        )
        if cursor.rowcount != 1:
            raise ValueError("Недостаточно средств")
        now = int(time.time())
        cursor = await db.execute(
            "INSERT INTO wallet_withdrawal_requests(user_id,request_key,amount,method,details,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
            (user_id, request_key, amount, method, details, now, now),
        )
        request_id = cursor.lastrowid
        await db.execute(
            "INSERT INTO wallet_withdrawal_events(request_id,actor_id,action,created_at) VALUES(?,?,?,?)",
            (request_id, user_id, "created", now),
        )
        row = await (await db.execute("SELECT * FROM wallet_withdrawal_requests WHERE id=?", (request_id,))).fetchone()
        await db.commit()
        return dict(row)


async def transition(request_id, admin_id, action):
    transitions = {"processing": ("pending",), "paid": ("pending", "processing"), "rejected": ("pending", "processing")}
    if action not in transitions:
        raise ValueError("Неизвестный статус")
    import account_api
    if not await account_api.admin_allowed(admin_id):
        raise ValueError("Нет доступа")
    async with aiosqlite.connect(database.DB_NAME, timeout=30) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("BEGIN IMMEDIATE")
        row = await (await db.execute("SELECT * FROM wallet_withdrawal_requests WHERE id=?", (request_id,))).fetchone()
        if not row:
            raise ValueError("Заявка не найдена")
        if row["status"] == action:
            return dict(row)
        if row["status"] not in transitions[action]:
            raise ValueError("Заявка уже закрыта")
        if action == "rejected":
            await db.execute("UPDATE users SET balance=balance+? WHERE user_id=?", (row["amount"], row["user_id"]))
        now = int(time.time())
        await db.execute("UPDATE wallet_withdrawal_requests SET status=?,updated_at=? WHERE id=?", (action, now, request_id))
        await db.execute("INSERT INTO wallet_withdrawal_events(request_id,actor_id,action,created_at) VALUES(?,?,?,?)",
                         (request_id, admin_id, action, now))
        await db.commit()
        return dict(await (await db.execute("SELECT * FROM wallet_withdrawal_requests WHERE id=?", (request_id,))).fetchone())
