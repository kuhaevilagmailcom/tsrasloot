import aiosqlite
import logging
import time
import sqlite3
import asyncio
import os
from datetime import datetime, timedelta
from typing import Optional, List, Tuple

logger = logging.getLogger(__name__)
DB_NAME = os.getenv("DB_PATH", "casino_bot.db")

async def admin_adjust_balance(actor: int, user_id: int, delta: int, update_id: int) -> Optional[int]:
    async with aiosqlite.connect(DB_NAME) as db:
        await db.execute("BEGIN IMMEDIATE")
        cursor = await db.execute("SELECT balance_after FROM admin_balance_changes WHERE update_id=?", (update_id,))
        previous = await cursor.fetchone()
        if previous is not None:
            return previous[0]
        cursor = await db.execute(
            "UPDATE users SET balance=balance+? WHERE user_id=? AND balance+?>=0 RETURNING balance",
            (delta, user_id, delta),
        )
        changed = await cursor.fetchone()
        await cursor.close()
        if changed is None:
            return None
        balance = changed[0]
        await db.execute(
            "INSERT INTO admin_balance_changes(update_id, admin_id, user_id, delta, balance_after) VALUES(?, ?, ?, ?, ?)",
            (update_id, actor, user_id, delta, balance),
        )
        await db.commit()
        return balance

async def debit_balance(user_id: int, amount: int) -> bool:
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("UPDATE users SET balance=balance-? WHERE user_id=? AND balance>=?", (amount, user_id, amount))
        await db.commit()
        return cursor.rowcount == 1

async def create_deposit_order(payload: str, user_id: int, amount: int):
    async with aiosqlite.connect(DB_NAME) as db:
        await db.execute("INSERT INTO deposit_orders(payload, user_id, amount, created_at) VALUES(?, ?, ?, ?)", (payload, user_id, amount, int(time.time())))
        await db.commit()

async def valid_deposit_order(payload: str, user_id: int, amount: int, currency: str) -> bool:
    if currency != 'XTR':
        return False
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT 1 FROM deposit_orders WHERE payload=? AND user_id=? AND amount=? AND paid=0", (payload, user_id, amount))
        return await cursor.fetchone() is not None

async def credit_deposit(payload: str, user_id: int, amount: int, currency: str, charge_id: str) -> bool:
    if currency != 'XTR' or not charge_id:
        return False
    async with aiosqlite.connect(DB_NAME, timeout=30) as db:
        await db.execute('BEGIN IMMEDIATE')
        try:
            cursor = await db.execute("SELECT 1 FROM deposit_orders WHERE payload=? AND user_id=? AND amount=? AND paid=0", (payload, user_id, amount))
            if not await cursor.fetchone():
                await db.rollback()
                return False
            cursor = await db.execute("INSERT OR IGNORE INTO deposit_charges(charge_id, payload) VALUES(?, ?)", (charge_id, payload))
            if cursor.rowcount != 1:
                await db.rollback()
                return False
            cursor = await db.execute("UPDATE users SET balance=balance+? WHERE user_id=?", (amount, user_id))
            if cursor.rowcount != 1:
                await db.rollback()
                return False
            await db.execute("UPDATE deposit_orders SET paid=1 WHERE payload=?", (payload,))
            await db.execute("INSERT INTO deposits(user_id, amount) VALUES(?, ?)", (user_id, amount))
            import player_services
            await player_services.deposit_bonus(db, user_id, amount)
            await db.commit()
            return True
        except Exception:
            await db.rollback()
            raise

async def init_db():
    """Инициализирует базу данных, создает таблицы и выполняет миграции, если это необходимо."""
    import database_guard
    await asyncio.to_thread(database_guard.prepare, DB_NAME)
    async with aiosqlite.connect(DB_NAME) as db:
        # Включаем поддержку внешних ключей
        await db.execute('PRAGMA foreign_keys = ON;')
        await db.execute("""CREATE TABLE IF NOT EXISTS bot_replays(
            token TEXT PRIMARY KEY,user_id INTEGER NOT NULL,chat_id INTEGER NOT NULL,
            game TEXT NOT NULL,bet INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0)""")

        import player_services
        await db.executescript(player_services.SCHEMA)
        await db.execute('CREATE TABLE IF NOT EXISTS deposit_orders (payload TEXT PRIMARY KEY, user_id INTEGER NOT NULL, amount INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0)')
        columns = {row[1] for row in await (await db.execute("PRAGMA table_info(deposit_orders)")).fetchall()}
        if "created_at" not in columns:
            await db.execute("ALTER TABLE deposit_orders ADD COLUMN created_at INTEGER")
        await db.execute('CREATE TABLE IF NOT EXISTS deposit_charges (charge_id TEXT PRIMARY KEY, payload TEXT NOT NULL UNIQUE)')
        await db.execute("""CREATE TABLE IF NOT EXISTS admin_balance_changes (
            update_id INTEGER PRIMARY KEY, admin_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
            delta INTEGER NOT NULL, balance_after INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )""")

        # Миграция таблицы required_subscriptions, если она в старом формате
        cursor = await db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='required_subscriptions'")
        if await cursor.fetchone():
            cursor = await db.execute("PRAGMA table_info(required_subscriptions)")
            columns = {row[1]: row[5] for row in await cursor.fetchall()} # name: pk
            if 'id' in columns and columns.get('id') == 1:
                logger.info("Обнаружена устаревшая схема 'required_subscriptions'. Запускается миграция...")
                try:
                    await db.execute('ALTER TABLE required_subscriptions RENAME TO _required_subscriptions_old;')
                    logger.info("Старая таблица переименована в '_required_subscriptions_old'.")

                    await db.execute('''
                        CREATE TABLE required_subscriptions (
                            chat_id TEXT PRIMARY KEY,
                            chat_title TEXT NOT NULL,
                            chat_type TEXT NOT NULL,
                            invite_link TEXT,
                            chat_username TEXT,
                            is_active BOOLEAN DEFAULT TRUE,
                            created_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                        )
                    ''')
                    logger.info("Новая таблица 'required_subscriptions' создана.")

                    await db.execute('''
                        INSERT INTO required_subscriptions (chat_id, chat_title, chat_type, invite_link, chat_username, is_active, created_date)
                        SELECT chat_id, chat_title, chat_type, invite_link, chat_username, is_active, created_date
                        FROM _required_subscriptions_old
                    ''')
                    logger.info("Данные перенесены в новую таблицу.")

                    await db.execute('DROP TABLE _required_subscriptions_old;')
                    logger.info("Старая таблица удалена.")

                    await db.commit()
                    logger.info("Миграция 'required_subscriptions' успешно завершена.")
                except Exception as e:
                    logger.error(f"Ошибка во время миграции 'required_subscriptions': {e}. Может потребоваться ручное вмешательство.")
                    await db.rollback()

        # Создание основных таблиц
        # Создаем таблицу пользователей
        await db.execute('''
            CREATE TABLE IF NOT EXISTS users (
                user_id INTEGER PRIMARY KEY,
                username TEXT,
                balance INTEGER DEFAULT 0,
                nickname TEXT
            )
        ''')
        
        # Создаем таблицу рефералов
        await db.execute('''
            CREATE TABLE IF NOT EXISTS referrals (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                referrer_id INTEGER NOT NULL,
                referred_id INTEGER NOT NULL,
                registration_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                total_earnings INTEGER DEFAULT 0,
                FOREIGN KEY (referrer_id) REFERENCES users (user_id),
                FOREIGN KEY (referred_id) REFERENCES users (user_id),
                UNIQUE(referrer_id, referred_id)
            )
        ''')
        
        # Создаем таблицу обязательных подписок
        await db.execute('''
            CREATE TABLE IF NOT EXISTS required_subscriptions (
                chat_id TEXT PRIMARY KEY,
                chat_title TEXT NOT NULL,
                chat_type TEXT NOT NULL,
                invite_link TEXT,
                chat_username TEXT,
                is_active BOOLEAN DEFAULT TRUE,
                created_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')

        # Миграция: добавляем столбцы, если они отсутствуют
        try:
            cursor = await db.execute("PRAGMA table_info(required_subscriptions)")
            columns = [row[1] for row in await cursor.fetchall()]
            if 'chat_username' not in columns:
                await db.execute('ALTER TABLE required_subscriptions ADD COLUMN chat_username TEXT')
            if 'invite_link' not in columns:
                await db.execute('ALTER TABLE required_subscriptions ADD COLUMN invite_link TEXT')
        except Exception as e:
            logger.error(f"Ошибка миграции таблицы required_subscriptions: {e}")
        
        # Миграция таблицы users: добавляем недостающие столбцы
        try:
            cursor = await db.execute("PRAGMA table_info(users)")
            columns = [row[1] for row in await cursor.fetchall()]
            
            # Добавляем столбцы для статистики, если их нет
            if 'total_games' not in columns:
                await db.execute('ALTER TABLE users ADD COLUMN total_games INTEGER DEFAULT 0')
            if 'total_wins' not in columns:
                await db.execute('ALTER TABLE users ADD COLUMN total_wins INTEGER DEFAULT 0')
            if 'total_bets' not in columns:
                await db.execute('ALTER TABLE users ADD COLUMN total_bets INTEGER DEFAULT 0')
            if 'total_winnings' not in columns:
                await db.execute('ALTER TABLE users ADD COLUMN total_winnings INTEGER DEFAULT 0')
            if 'biggest_win' not in columns:
                await db.execute('ALTER TABLE users ADD COLUMN biggest_win INTEGER DEFAULT 0')
            if 'vip_level' not in columns:
                await db.execute('ALTER TABLE users ADD COLUMN vip_level INTEGER DEFAULT 0')
            if 'last_daily_bonus' not in columns:
                await db.execute('ALTER TABLE users ADD COLUMN last_daily_bonus TIMESTAMP')
            if 'welcome_bonus_claimed' not in columns:
                await db.execute('ALTER TABLE users ADD COLUMN welcome_bonus_claimed BOOLEAN DEFAULT FALSE')
            
            await db.commit()
            logger.info("Миграция таблицы users завершена")
        except Exception as e:
            logger.error(f"Ошибка миграции таблицы users: {e}")
        
        # Создаем таблицу подписок пользователей
        await db.execute('''
            CREATE TABLE IF NOT EXISTS user_subscriptions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                chat_id TEXT NOT NULL,
                subscription_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (user_id),
                UNIQUE(user_id, chat_id)
            )
        ''')
        
        # Создаем таблицу бонусов
        await db.execute('''
            CREATE TABLE IF NOT EXISTS bonuses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                bonus_type TEXT NOT NULL,
                amount INTEGER NOT NULL,
                description TEXT,
                created_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (user_id)
            )
        ''')
        
        # Создаем таблицу достижений
        await db.execute('''
            CREATE TABLE IF NOT EXISTS achievements (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                achievement_type TEXT NOT NULL,
                achievement_name TEXT NOT NULL,
                description TEXT,
                reward INTEGER DEFAULT 0,
                earned_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (user_id),
                UNIQUE(user_id, achievement_type)
            )
        ''')
        
        # Создаем таблицу игр
        await db.execute('''
            CREATE TABLE IF NOT EXISTS games (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                game_type TEXT NOT NULL,
                bet_amount INTEGER NOT NULL,
                win_amount INTEGER NOT NULL,
                dice_value INTEGER DEFAULT 0,
                game_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (user_id)
            )
        ''')

        # Создаем таблицу пополнений
        await db.execute('''
            CREATE TABLE IF NOT EXISTS deposits (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                amount INTEGER NOT NULL,
                date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (user_id)
            )
        ''')

        # Создаем таблицу выводов
        await db.execute('''
            CREATE TABLE IF NOT EXISTS withdrawals (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                amount INTEGER NOT NULL,
                date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (user_id)
            )
        ''')

        # Создаем таблицу администраторов
        await db.execute('''
            CREATE TABLE IF NOT EXISTS admins (
                user_id INTEGER PRIMARY KEY,
                added_by INTEGER,
                date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        
        # Создаем таблицу для ежедневной статистики
        await db.execute('''
            CREATE TABLE IF NOT EXISTS daily_stats (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                date TEXT NOT NULL,
                games_played INTEGER DEFAULT 0,
                games_won INTEGER DEFAULT 0,
                total_bets INTEGER DEFAULT 0,
                total_winnings INTEGER DEFAULT 0,
                UNIQUE(user_id, date),
                FOREIGN KEY (user_id) REFERENCES users (user_id)
            )
        ''')
        
        # Миграция: добавляем недостающие столбцы в таблицу users
        cursor = await db.execute("PRAGMA table_info(users)")
        existing_columns = [row[1] for row in await cursor.fetchall()]

        columns_to_add = {
            'last_game_time': 'TIMESTAMP',
            'last_daily_bonus': 'TIMESTAMP',
            'total_games': 'INTEGER DEFAULT 0',
            'total_wins': 'INTEGER DEFAULT 0',
            'total_losses': 'INTEGER DEFAULT 0',
            'total_bets': 'INTEGER DEFAULT 0',
            'total_winnings': 'INTEGER DEFAULT 0',
            'biggest_win': 'INTEGER DEFAULT 0',
            'games_today': 'INTEGER DEFAULT 0',
            'wins_today': 'INTEGER DEFAULT 0',
            'is_vip': 'BOOLEAN DEFAULT FALSE',
            'vip_level': 'INTEGER DEFAULT 0',
            'last_withdrawal_time': 'INTEGER DEFAULT 0',
            'withdrawal_requests_count': 'INTEGER DEFAULT 0',
            'referrer_id': 'INTEGER DEFAULT NULL',
            'referral_code': 'TEXT',
            'total_referral_earnings': 'INTEGER DEFAULT 0',
            'total_referrals': 'INTEGER DEFAULT 0',
            'welcome_bonus_claimed': 'BOOLEAN DEFAULT FALSE'
        }

        if 'registration_date' not in existing_columns:
            try:
                await db.execute('ALTER TABLE users ADD COLUMN registration_date TIMESTAMP')
                await db.execute('UPDATE users SET registration_date = CURRENT_TIMESTAMP WHERE registration_date IS NULL')
            except sqlite3.OperationalError as e:
                logger.warning(f"Не удалось добавить столбец registration_date: {e}")

        for col_name, col_def in columns_to_add.items():
            if col_name not in existing_columns:
                try:
                    await db.execute(f'ALTER TABLE users ADD COLUMN {col_name} {col_def}')
                except sqlite3.OperationalError as e:
                    logger.warning(f"Не удалось добавить столбец {col_name}: {e}")
        
        await db.commit()
        
        await db.execute('CREATE UNIQUE INDEX IF NOT EXISTS users_referral_code ON users(referral_code) WHERE referral_code IS NOT NULL')
        await db.commit()
        # Инициализируем таблицы для дуэлей
        await init_duels_table()
        await asyncio.to_thread(database_guard.mark, DB_NAME)
        
        logger.info("База данных успешно инициализирована.")

async def init_duels_table():
    """Инициализирует таблицу дуэлей"""
    async with aiosqlite.connect(DB_NAME) as db:
        await db.execute('''
            CREATE TABLE IF NOT EXISTS duels (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                challenger_id INTEGER NOT NULL,
                challenger_username TEXT NOT NULL,
                opponent_username TEXT NOT NULL,
                bet_amount INTEGER NOT NULL,
                status TEXT DEFAULT 'pending',
                created_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                opponent_id INTEGER,
                opponent_username_final TEXT,
                challenger_choice TEXT,
                opponent_choice TEXT,
                winner_id INTEGER,
                winner_username TEXT,
                completed_date TIMESTAMP
            )
        ''')
        await db.commit()

async def create_duel_challenge(challenger_id: int, challenger_username: str, opponent_username: str, bet_amount: int) -> int:
    """Создает вызов на дуэль"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute(
            "INSERT INTO duels (challenger_id, challenger_username, opponent_username, bet_amount) VALUES (?, ?, ?, ?)",
            (challenger_id, challenger_username, opponent_username, bet_amount)
        )
        await db.commit()
        return cursor.lastrowid

async def get_user_by_username(username: str):
    """Получает пользователя по username (без @)"""
    # Убираем @ если он есть в начале
    if username.startswith('@'):
        username = username[1:]
    
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT user_id, username FROM users WHERE username = ?", (username,))
        result = await cursor.fetchone()
        if result:
            return {
                'user_id': result[0],
                'username': result[1]
            }
        return None

async def get_all_users() -> list:
    """Получает всех пользователей"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT user_id FROM users")
        rows = await cursor.fetchall()
        return [{'user_id': row[0]} for row in rows]

async def add_user_if_not_exists(user_id: int, username: str, referral_code: str = None):
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT user_id FROM users WHERE user_id = ?", (user_id,))
        if not await cursor.fetchone():
            await db.execute(
                "INSERT INTO users (user_id, username) VALUES (?, ?)", 
                (user_id, username)
            )
            
            if referral_code:
                referrer = await get_user_by_referral_code(referral_code, db)
                if referrer and referrer['user_id'] != user_id:
                    await add_referral(referrer['user_id'], user_id, db)
        else:
            await db.execute("UPDATE users SET username = ? WHERE user_id = ?", (username, user_id))
        
        await db.commit()

async def get_user(user_id: int) -> Optional[dict]:
    """Получить полную информацию о пользователе"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("""
            SELECT user_id, username, balance, nickname, registration_date, last_game_time, 
                   last_daily_bonus, total_games, total_wins, total_losses, total_bets, 
                   total_winnings, biggest_win, games_today, wins_today, is_vip, vip_level,
                   last_withdrawal_time, withdrawal_requests_count, welcome_bonus_claimed
            FROM users WHERE user_id = ?
        """, (user_id,))
        row = await cursor.fetchone()
        if row:
            return {
                'user_id': row[0],
                'username': row[1],
                'balance': row[2],
                'nickname': row[3],
                'registration_date': row[4],
                'last_game_time': row[5],
                'last_daily_bonus': row[6],
                'total_games': row[7],
                'total_wins': row[8],
                'total_losses': row[9],
                'total_bets': row[10],
                'total_winnings': row[11],
                'biggest_win': row[12],
                'games_today': row[13],
                'wins_today': row[14],
                'is_vip': row[15],
                'vip_level': row[16],
                'last_withdrawal_time': row[17],
                'withdrawal_requests_count': row[18],
                'welcome_bonus_claimed': row[19]
            }
        return None

async def get_user_balance(user_id: int) -> int:
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT balance FROM users WHERE user_id = ?", (user_id,))
        row = await cursor.fetchone()
        return row[0] if row else 0

async def update_user_balance(user_id: int, amount: int, relative: bool = False):
    async with aiosqlite.connect(DB_NAME) as db:
        if relative:
            await db.execute("UPDATE users SET balance = balance + ? WHERE user_id = ?", (amount, user_id))
        else:
            await db.execute("UPDATE users SET balance = ? WHERE user_id = ?", (amount, user_id))
        await db.commit()

async def update_user_stats(user_id: int, bet: int, win_amount: int, game_type: str = 'unknown', dice_value: int = 0):
    is_win = 1 if win_amount > bet else 0
    is_loss = 1 if win_amount == 0 else 0
    net_win = win_amount - bet
    
    async with aiosqlite.connect(DB_NAME) as db:
        # Обновляем общую статистику
        await db.execute("""
            UPDATE users 
            SET total_games = total_games + 1,
                total_wins = total_wins + ?,
                total_losses = total_losses + ?,
                total_bets = total_bets + ?,
                total_winnings = total_winnings + ?,
                biggest_win = CASE WHEN ? > biggest_win THEN ? ELSE biggest_win END,
                games_today = games_today + 1,
                wins_today = wins_today + ?
            WHERE user_id = ?
        """, (is_win, is_loss, bet, win_amount, net_win, net_win, is_win, user_id))
        
        # Записываем игру в таблицу игр
        cursor = await db.execute("""
            INSERT INTO games (user_id, game_type, bet_amount, win_amount, dice_value)
            VALUES (?, ?, ?, ?, ?)
        """, (user_id, game_type, bet, win_amount, dice_value))
        import player_services
        wager_id = cursor.lastrowid
        await db.execute("INSERT OR IGNORE INTO promo_wager_events(event,user_id,amount) VALUES(?,?,?)",
                         ("bot:"+str(wager_id),user_id,bet))
        remaining=bet
        rows=await (await db.execute("SELECT id,remaining FROM promo_wager_requirements WHERE user_id=? AND remaining>0 ORDER BY id",(user_id,))).fetchall()
        for row in rows:
            used=min(remaining,row[1])
            await db.execute("UPDATE promo_wager_requirements SET remaining=remaining-? WHERE id=?",(used,row[0]))
            remaining-=used
            if remaining<=0:break
        await db.commit()
    
    # Обрабатываем реферальные выплаты при проигрыше
    if win_amount == 0 and bet > 0:
        await process_referral_earnings(user_id, bet)

async def get_top_users(limit: int = 10) -> list[aiosqlite.Row]:
    async with aiosqlite.connect(DB_NAME) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute("SELECT user_id, username, nickname, balance FROM users ORDER BY balance DESC LIMIT ?", (limit,))
        return await cursor.fetchall()

async def set_user_nickname(user_id: int, nickname: str):
    async with aiosqlite.connect(DB_NAME) as db:
        await db.execute("UPDATE users SET nickname = ? WHERE user_id = ?", (nickname, user_id))
        await db.commit()

async def get_all_user_ids() -> list[int]:
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT user_id FROM users")
        rows = await cursor.fetchall()
        return [row[0] for row in rows]

async def get_global_stats() -> dict | None:
    async with aiosqlite.connect(DB_NAME) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute("""
            SELECT 
                COUNT(user_id) as total_users,
                SUM(balance) as total_balance,
                SUM(total_games) as total_games,
                SUM(total_bets) as total_wager,
                SUM(total_bets - total_winnings) as casino_profit
            FROM users
        """)
        row = await cursor.fetchone()
        return dict(row) if row else None

async def check_nickname_exists(nickname: str) -> bool:
    """Проверяет, существует ли уже такой никнейм"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT user_id FROM users WHERE nickname = ?", (nickname,))
        return await cursor.fetchone() is not None

async def can_play_game(user_id: int, cooldown_seconds: int = 3) -> bool:
    """Проверяет, может ли пользователь играть (защита от спама)"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT last_game_time FROM users WHERE user_id = ?", (user_id,))
        row = await cursor.fetchone()
        if not row:
            return True
        
        last_game_time = row[0] or 0
        current_time = int(time.time())
        return (current_time - last_game_time) >= cooldown_seconds

async def update_last_game_time(user_id: int):
    """Обновляет время последней игры"""
    async with aiosqlite.connect(DB_NAME) as db:
        await db.execute("UPDATE users SET last_game_time = ? WHERE user_id = ?", (int(time.time()), user_id))
        await db.commit()

async def can_request_withdrawal(user_id: int, cooldown_hours: int = 1) -> bool:
    """Проверяет, может ли пользователь запросить вывод средств"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT last_withdrawal_time, withdrawal_requests_count FROM users WHERE user_id = ?", (user_id,))
        row = await cursor.fetchone()
        if not row:
            return True
        
        last_withdrawal_time = row[0] or 0
        requests_count = row[1] or 0
        current_time = int(time.time())
        
        # Проверяем временной интервал
        if (current_time - last_withdrawal_time) < (cooldown_hours * 3600):
            return False
        
        # Проверяем количество запросов (максимум 3 в день)
        if requests_count >= 3:
            return False
        
        return True

async def update_withdrawal_request(user_id: int):
    """Обновляет статистику запроса на вывод"""
    async with aiosqlite.connect(DB_NAME) as db:
        await db.execute("""
            UPDATE users 
            SET last_withdrawal_time = ?, withdrawal_requests_count = withdrawal_requests_count + 1 
            WHERE user_id = ?
        """, (int(time.time()), user_id))
        await db.commit()

async def reset_daily_withdrawal_count():
    """Сбрасывает счетчик ежедневных запросов на вывод (вызывается раз в день)"""
    async with aiosqlite.connect(DB_NAME) as db:
        await db.execute("UPDATE users SET withdrawal_requests_count = 0")
        await db.commit()

async def get_user_stats(user_id: int) -> dict:
    """Получение статистики пользователя"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute('''
            SELECT 
                total_games, total_wins, total_losses, total_bets, total_winnings,
                biggest_win, games_today, wins_today, vip_level, nickname
            FROM users WHERE user_id = ?
        ''', (user_id,))
        
        result = await cursor.fetchone()
        if result:
            total_games, total_wins, total_losses, total_bets, total_winnings, biggest_win, games_today, wins_today, vip_level, nickname = result
            
            # Получаем количество достижений и бонусов
            cursor = await db.execute('SELECT COUNT(*) FROM achievements WHERE user_id = ?', (user_id,))
            achievements_count = (await cursor.fetchone())[0]
            
            cursor = await db.execute('SELECT COUNT(*) FROM bonuses WHERE user_id = ?', (user_id,))
            bonuses_claimed = (await cursor.fetchone())[0]
            
            win_rate = (total_wins / total_games * 100) if total_games > 0 else 0
            
            return {
                'total_games': total_games or 0,
                'total_wins': total_wins or 0,
                'total_losses': total_losses or 0,
                'total_bets': total_bets or 0,
                'total_winnings': total_winnings or 0,
                'biggest_win': biggest_win or 0,
                'games_today': games_today or 0,
                'wins_today': wins_today or 0,
                'vip_level': vip_level or 0,
                'nickname': nickname,
                'win_rate': round(win_rate, 1),
                'achievements_count': achievements_count,
                'bonuses_claimed': bonuses_claimed
            }
        return {}

async def can_claim_daily_bonus(user_id: int) -> bool:
    """Проверка возможности получения ежедневного бонуса"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute('SELECT last_daily_bonus FROM users WHERE user_id = ?', (user_id,))
        result = await cursor.fetchone()
        if not result or not result[0]:
            return True
        
        last_bonus = datetime.fromisoformat(result[0])
        now = datetime.now()
        
        # Проверяем, прошло ли 24 часа с последнего бонуса
        return (now - last_bonus).total_seconds() >= 86400

async def mark_daily_bonus_claimed(user_id: int) -> bool:
    """Отмечает, что ежедневный бонус получен"""
    async with aiosqlite.connect(DB_NAME) as db:
        try:
            await db.execute(
                'UPDATE users SET last_daily_bonus = CURRENT_TIMESTAMP WHERE user_id = ?',
                (user_id,)
            )
            await db.commit()
            return True
        except Exception as e:
            logger.error(f"Ошибка при отметке ежедневного бонуса: {e}")
            return False

async def mark_welcome_bonus_claimed(user_id: int) -> bool:
    """Отмечает, что приветственный бонус получен"""
    async with aiosqlite.connect(DB_NAME) as db:
        try:
            await db.execute(
                'UPDATE users SET welcome_bonus_claimed = TRUE WHERE user_id = ?',
                (user_id,)
            )
            await db.commit()
            return True
        except Exception as e:
            logger.error(f"Ошибка при отметке приветственного бонуса: {e}")
            return False

async def process_referral_earnings(user_id: int, bet_amount: int):
    """Обрабатывает реферальные выплаты при проигрыше пользователя"""
    async with aiosqlite.connect(DB_NAME) as db:
        try:
            # Получаем реферера пользователя
            cursor = await db.execute("SELECT referrer_id FROM users WHERE user_id = ?", (user_id,))
            result = await cursor.fetchone()
            if not result or not result[0]:
                return  # У пользователя нет реферера
            
            referrer_id = result[0]
            
            # Рассчитываем реферальную выплату (50% от проигрыша)
            referral_amount = int(bet_amount * 0.5)
            
            # Начисляем реферальную выплату
            await db.execute(
                "UPDATE users SET balance = balance + ?, total_referral_earnings = total_referral_earnings + ? WHERE user_id = ?",
                (referral_amount, referral_amount, referrer_id)
            )
            
            # Обновляем таблицу рефералов (увеличиваем total_earnings)
            await db.execute(
                "UPDATE referrals SET total_earnings = total_earnings + ? WHERE referrer_id = ? AND referred_id = ?",
                (referral_amount, referrer_id, user_id)
            )
            
            await db.commit()
            logger.info(f"Реферальная выплата {referral_amount} ⭐ начислена пользователю {referrer_id} от проигрыша {user_id}")
            
        except Exception as e:
            logger.error(f"Ошибка при обработке реферальных выплат: {e}")

async def get_user_by_referral_code(referral_code: str, db=None):
    """Получает пользователя по реферальному коду"""
    if db is None:
        async with aiosqlite.connect(DB_NAME) as db:
            cursor = await db.execute("SELECT user_id, username FROM users WHERE referral_code = ?", (referral_code,))
            result = await cursor.fetchone()
            return dict(result) if result else None
    else:
        cursor = await db.execute("SELECT user_id, username FROM users WHERE referral_code = ?", (referral_code,))
        result = await cursor.fetchone()
        return dict(result) if result else None

async def add_referral(referrer_id: int, referred_id: int, db=None):
    """Добавляет реферальную связь"""
    if db is None:
        async with aiosqlite.connect(DB_NAME) as db:
            try:
                # Добавляем запись в таблицу рефералов
                await db.execute(
                    "INSERT INTO referrals (referrer_id, referred_id, total_earnings) VALUES (?, ?, 0)",
                    (referrer_id, referred_id)
                )
                # Устанавливаем реферера для пользователя
                await db.execute(
                    "UPDATE users SET referrer_id = ? WHERE user_id = ?",
                    (referrer_id, referred_id)
                )
                # Увеличиваем счетчик рефералов у реферера
                await db.execute(
                    "UPDATE users SET total_referrals = total_referrals + 1 WHERE user_id = ?",
                    (referrer_id,)
                )
                await db.commit()
                logger.info(f"Пользователь {referred_id} добавлен как реферал к {referrer_id}")
                return True
            except Exception as e:
                logger.error(f"Ошибка при добавлении реферала: {e}")
                return False
    else:
        try:
            # Добавляем запись в таблицу рефералов
            await db.execute(
                "INSERT INTO referrals (referrer_id, referred_id, total_earnings) VALUES (?, ?, 0)",
                (referrer_id, referred_id)
            )
            # Устанавливаем реферера для пользователя
            await db.execute(
                "UPDATE users SET referrer_id = ? WHERE user_id = ?",
                (referrer_id, referred_id)
            )
            # Увеличиваем счетчик рефералов у реферера
            await db.execute(
                "UPDATE users SET total_referrals = total_referrals + 1 WHERE user_id = ?",
                (referrer_id,)
            )
            logger.info(f"Пользователь {referred_id} добавлен как реферал к {referrer_id}")
            return True
        except Exception as e:
            logger.error(f"Ошибка при добавлении реферала: {e}")
            return False

async def get_referral_code(user_id: int) -> str:
    """Получает или генерирует реферальный код для пользователя"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT referral_code FROM users WHERE user_id = ?", (user_id,))
        result = await cursor.fetchone()
        
        if result and result[0]:
            return result[0]
        
        # Генерируем новый код
        import random
        import string
        code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=8))
        
        # Проверяем уникальность
        while True:
            cursor = await db.execute("SELECT user_id FROM users WHERE referral_code = ?", (code,))
            if not await cursor.fetchone():
                break
            code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=8))
        
        # Сохраняем код
        await db.execute("UPDATE users SET referral_code = ? WHERE user_id = ?", (code, user_id))
        await db.commit()
        
        return code

async def get_referral_stats(user_id: int) -> dict:
    """Получает статистику рефералов пользователя"""
    async with aiosqlite.connect(DB_NAME) as db:
        # Получаем общую статистику
        cursor = await db.execute("""
            SELECT total_referrals, total_referral_earnings 
            FROM users WHERE user_id = ?
        """, (user_id,))
        result = await cursor.fetchone()
        
        if not result:
            return {'total_referrals': 0, 'total_earnings': 0, 'referrals': []}
        
        total_referrals, total_earnings = result
        
        # Получаем список рефералов
        cursor = await db.execute("""
            SELECT r.referred_id, u.username, u.nickname, r.total_earnings
            FROM referrals r
            JOIN users u ON r.referred_id = u.user_id
            WHERE r.referrer_id = ?
            ORDER BY r.registration_date DESC
        """, (user_id,))
        
        referrals = []
        for row in await cursor.fetchall():
            referrals.append({
                'user_id': row[0],
                'username': row[1],
                'nickname': row[2],
                'total_earnings': row[3] or 0
            })
        
        return {
            'total_referrals': total_referrals or 0,
            'total_earnings': total_earnings or 0,
            'referrals': referrals
        }

async def get_duel_by_id(duel_id: int) -> dict:
    """Получает дуэль по ID"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("""
            SELECT id, challenger_id, challenger_username, opponent_id, opponent_username_final,
                   bet_amount, status, created_date
            FROM duels WHERE id = ?
        """, (duel_id,))
        result = await cursor.fetchone()
        if result:
            return {
                'id': result[0],
                'challenger_id': result[1],
                'challenger_username': result[2],
                'opponent_id': result[3],
                'opponent_username_final': result[4],
                'bet_amount': result[5],
                'status': result[6],
                'created_date': result[7]
            }
        return None

async def accept_duel(duel_id: int, opponent_id: int, opponent_username: str) -> bool:
    """Принимает дуэль"""
    async with aiosqlite.connect(DB_NAME) as db:
        try:
            await db.execute("""
                UPDATE duels 
                SET status = 'accepted', opponent_id = ?, opponent_username_final = ?
                WHERE id = ?
            """, (opponent_id, opponent_username, duel_id))
            await db.commit()
            return True
        except Exception as e:
            logger.error(f"Ошибка при принятии дуэли: {e}")
            return False

async def decline_duel(duel_id: int) -> bool:
    """Отклоняет дуэль"""
    async with aiosqlite.connect(DB_NAME) as db:
        try:
            await db.execute("UPDATE duels SET status = 'declined' WHERE id = ?", (duel_id,))
            await db.commit()
            return True
        except Exception as e:
            logger.error(f"Ошибка при отклонении дуэли: {e}")
            return False

async def complete_duel(duel_id: int, challenger_choice: str, opponent_choice: str) -> bool:
    """Завершает дуэль и определяет победителя"""
    async with aiosqlite.connect(DB_NAME) as db:
        try:
            # Определяем победителя
            if challenger_choice == opponent_choice:
                # Ничья - возвращаем ставки
                await db.execute("UPDATE duels SET status = 'draw' WHERE id = ?", (duel_id,))
            elif (challenger_choice == "камень" and opponent_choice == "ножницы") or \
                 (challenger_choice == "ножницы" and opponent_choice == "бумага") or \
                 (challenger_choice == "бумага" and opponent_choice == "камень"):
                # Победил вызывающий
                await db.execute("""
                    UPDATE duels 
                    SET status = 'completed', winner_id = challenger_id, winner_username = challenger_username
                    WHERE id = ?
                """, (duel_id,))
                
                # Получаем информацию о дуэли для начисления выигрыша
                cursor = await db.execute("SELECT challenger_id, bet_amount FROM duels WHERE id = ?", (duel_id,))
                duel_info = await cursor.fetchone()
                if duel_info:
                    winner_id, bet_amount = duel_info
                    # Начисляем выигрыш (ставка + ставка противника)
                    await db.execute("UPDATE users SET balance = balance + ? WHERE user_id = ?", (bet_amount * 2, winner_id))
            else:
                # Победил противник
                await db.execute("""
                    UPDATE duels 
                    SET status = 'completed', winner_id = opponent_id, winner_username = opponent_username_final
                    WHERE id = ?
                """, (duel_id,))
                
                # Получаем информацию о дуэли для начисления выигрыша
                cursor = await db.execute("SELECT opponent_id, bet_amount FROM duels WHERE id = ?", (duel_id,))
                duel_info = await cursor.fetchone()
                if duel_info:
                    winner_id, bet_amount = duel_info
                    # Начисляем выигрыш (ставка + ставка противника)
                    await db.execute("UPDATE users SET balance = balance + ? WHERE user_id = ?", (bet_amount * 2, winner_id))
            
            await db.commit()
            return True
        except Exception as e:
            logger.error(f"Ошибка при завершении дуэли: {e}")
            return False

async def claim_daily_bonus(user_id: int) -> int:
    """Выдача ежедневного бонуса, без проверки подписок."""
    async with aiosqlite.connect(DB_NAME) as db:
        # Определяем размер бонуса (базовый 3 звезды + бонус за VIP, максимум 5)
        cursor = await db.execute('SELECT vip_level FROM users WHERE user_id = ?', (user_id,))
        vip_level = (await cursor.fetchone())[0] or 0
        
        base_bonus = 3
        vip_multiplier = 1 + (vip_level * 0.2)
        bonus_amount = min(int(base_bonus * vip_multiplier), 5)
        
        await db.execute(
            'UPDATE users SET balance = balance + ?, last_daily_bonus = CURRENT_TIMESTAMP WHERE user_id = ?',
            (bonus_amount, user_id)
        )
        
        await db.execute(
            "INSERT INTO bonuses (user_id, bonus_type, amount, description) VALUES (?, 'daily', ?, 'Ежедневный бонус')",
            (user_id, bonus_amount)
        )
        
        await db.commit()
        return bonus_amount

async def check_and_award_achievements(user_id: int, game_type: str, bet: int, win_amount: int) -> List[dict]:
    """Проверка и выдача достижений"""
    async with aiosqlite.connect(DB_NAME) as db:
        # Получаем статистику пользователя
        cursor = await db.execute('''
            SELECT total_games, total_wins, total_bets, total_winnings, biggest_win
            FROM users WHERE user_id = ?
        ''', (user_id,))
        
        stats = await cursor.fetchone()
        if not stats:
            return []
        
        total_games, total_wins, total_bets, total_winnings, biggest_win = stats
        
        # Проверяем уже полученные достижения
        cursor = await db.execute('SELECT achievement_type FROM achievements WHERE user_id = ?', (user_id,))
        existing_achievements = [row[0] for row in await cursor.fetchall()]
        
        new_achievements = []
        
        # Достижения за количество игр
        if total_games >= 10 and 'first_10_games' not in existing_achievements:
            new_achievements.append({
                'type': 'first_10_games',
                'name': 'Первые шаги',
                'description': 'Сыграйте 10 игр',
                'reward': 3
            })
        
        if total_games >= 100 and 'first_100_games' not in existing_achievements:
            new_achievements.append({
                'type': 'first_100_games',
                'name': 'Опытный игрок',
                'description': 'Сыграйте 100 игр',
                'reward': 5
            })
        
        # Достижения за выигрыши
        if total_wins >= 5 and 'first_5_wins' not in existing_achievements:
            new_achievements.append({
                'type': 'first_5_wins',
                'name': 'Первые победы',
                'description': 'Выиграйте 5 игр',
                'reward': 4
            })
        
        # Достижения за крупные выигрыши
        net_win = win_amount - bet
        if net_win >= 100 and 'big_winner' not in existing_achievements:
            new_achievements.append({
                'type': 'big_winner',
                'name': 'Крупный выигрыш',
                'description': f'Выиграйте {net_win} звезд за раз',
                'reward': 5
            })
        
        # Выдаем достижения
        for achievement in new_achievements:
            await db.execute('''
                INSERT INTO achievements (user_id, achievement_type, achievement_name, description, reward)
                VALUES (?, ?, ?, ?, ?)
            ''', (user_id, achievement['type'], achievement['name'], achievement['description'], achievement['reward']))
            
            # Добавляем награду к балансу
            await db.execute('UPDATE users SET balance = balance + ? WHERE user_id = ?', 
                          (achievement['reward'], user_id))
        
        await db.commit()
        return new_achievements

async def get_user_achievements(user_id: int) -> List[dict]:
    """Получение достижений пользователя"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute('''
            SELECT achievement_name, description, reward, unlocked_at
            FROM achievements WHERE user_id = ?
            ORDER BY unlocked_at DESC
        ''', (user_id,))
        
        achievements = []
        for row in await cursor.fetchall():
            achievements.append({
                'name': row[0],
                'description': row[1],
                'reward': row[2],
                'unlocked_at': row[3]
            })
        
        return achievements

async def update_daily_stats(user_id: int, bet: int, win_amount: int, won: bool):
    """Обновление ежедневной статистики"""
    async with aiosqlite.connect(DB_NAME) as db:
        today = datetime.now().date().isoformat()
        
        # Проверяем, есть ли запись за сегодня
        cursor = await db.execute('SELECT id FROM daily_stats WHERE user_id = ? AND date = ?', (user_id, today))
        existing = await cursor.fetchone()
        
        if existing:
            # Обновляем существующую запись
            await db.execute('''
                UPDATE daily_stats 
                SET games_played = games_played + 1,
                    games_won = games_won + ?,
                    total_bets = total_bets + ?,
                    total_winnings = total_winnings + ?
                WHERE user_id = ? AND date = ?
            ''', (1 if won else 0, bet, win_amount, user_id, today))
        else:
            # Создаем новую запись
            await db.execute('''
                INSERT INTO daily_stats (user_id, date, games_played, games_won, total_bets, total_winnings)
                VALUES (?, ?, 1, ?, ?, ?)
            ''', (user_id, today, 1 if won else 0, bet, win_amount))
        
        await db.commit()

async def init_duels_table():
    """Инициализация таблицы дуэлей"""
    async with aiosqlite.connect(DB_NAME) as db:
        await db.execute('''
            CREATE TABLE IF NOT EXISTS duels (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                challenger_id INTEGER NOT NULL,
                challenger_username TEXT NOT NULL,
                opponent_username TEXT NOT NULL,
                bet_amount INTEGER NOT NULL,
                status TEXT DEFAULT 'pending',
                created_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                opponent_id INTEGER,
                opponent_username_final TEXT,
                challenger_choice TEXT,
                opponent_choice TEXT,
                winner_id INTEGER,
                winner_username TEXT,
                completed_date TIMESTAMP
            )
        ''')
        await db.commit()

async def create_duel_challenge(challenger_id: int, challenger_username: str, opponent_username: str, bet_amount: int) -> int:
    """Создает вызов на дуэль"""
    async with aiosqlite.connect(DB_NAME) as db:
        # Создаем таблицу дуэлей, если её нет
        await db.execute('''
            CREATE TABLE IF NOT EXISTS duels (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                challenger_id INTEGER NOT NULL,
                challenger_username TEXT NOT NULL,
                opponent_username TEXT NOT NULL,
                bet_amount INTEGER NOT NULL,
                status TEXT DEFAULT 'pending',
                created_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                opponent_id INTEGER,
                opponent_username_final TEXT,
                challenger_choice TEXT,
                opponent_choice TEXT,
                winner_id INTEGER,
                winner_username TEXT,
                completed_date TIMESTAMP
            )
        ''')
        
        cursor = await db.execute(
            "INSERT INTO duels (challenger_id, challenger_username, opponent_username, bet_amount) VALUES (?, ?, ?, ?)",
            (challenger_id, challenger_username, opponent_username, bet_amount)
        )
        await db.commit()
        return cursor.lastrowid

async def get_user_by_username(username: str):
    """Получает пользователя по username (без @)"""
    # Убираем @ если он есть
    if username.startswith('@'):
        username = username[1:]
    
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT user_id, username, balance, nickname FROM users WHERE username = ?", (username,))
        row = await cursor.fetchone()
        if row:
            return {
                'user_id': row[0],
                'username': row[1],
                'balance': row[2],
                'nickname': row[3]
            }
        return None

async def get_pending_duels_for_user(user_id: int) -> List[dict]:
    """Получение ожидающих дуэлей для пользователя"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute('''
            SELECT id, challenger_id, challenger_username, bet_amount, created_at
            FROM duels 
            WHERE opponent_username = (SELECT username FROM users WHERE user_id = ?) 
            AND status = 'pending'
            ORDER BY created_at DESC
        ''', (user_id,))
        
        duels = []
        for row in await cursor.fetchall():
            duels.append({
                'id': row[0],
                'challenger_id': row[1],
                'challenger_username': row[2],
                'bet_amount': row[3],
                'created_at': row[4]
            })
        return duels

async def accept_duel(duel_id: int, opponent_id: int, opponent_username: str) -> bool:
    """Принимает дуэль"""
    async with aiosqlite.connect(DB_NAME) as db:
        try:
            await db.execute(
                "UPDATE duels SET status = 'accepted', opponent_id = ?, opponent_username_final = ? WHERE id = ?",
                (opponent_id, opponent_username, duel_id)
            )
            await db.commit()
            return True
        except Exception as e:
            logger.error(f"Ошибка при принятии дуэли: {e}")
            return False

async def get_duel_by_id(duel_id: int):
    """Получает дуэль по ID"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT * FROM duels WHERE id = ?", (duel_id,))
        row = await cursor.fetchone()
        if row:
            # Проверяем длину кортежа и заполняем недостающие значения None
            row_length = len(row)
            return {
                'id': row[0] if row_length > 0 else None,
                'challenger_id': row[1] if row_length > 1 else None,
                'challenger_username': row[2] if row_length > 2 else None,
                'opponent_username': row[3] if row_length > 3 else None,
                'bet_amount': row[4] if row_length > 4 else None,
                'status': row[5] if row_length > 5 else None,
                'created_date': row[6] if row_length > 6 else None,
                'opponent_id': row[7] if row_length > 7 else None,
                'opponent_username_final': row[8] if row_length > 8 else None,
                'challenger_choice': row[9] if row_length > 9 else None,
                'opponent_choice': row[10] if row_length > 10 else None,
                'winner_id': row[11] if row_length > 11 else None,
                'winner_username': row[12] if row_length > 12 else None,
                'completed_date': row[13] if row_length > 13 else None
            }
        return None

async def complete_duel(duel_id: int, challenger_choice: str, opponent_choice: str) -> bool:
    """Завершает дуэль и определяет победителя"""
    async with aiosqlite.connect(DB_NAME) as db:
        try:
            # Определяем победителя
            winner_id = None
            winner_username = None
            
            if challenger_choice == opponent_choice:
                # Ничья - возвращаем ставки
                await db.execute("UPDATE duels SET status = 'draw', challenger_choice = ?, opponent_choice = ? WHERE id = ?", 
                               (challenger_choice, opponent_choice, duel_id))
                await db.commit()
                return True
            
            # Правила игры: камень > ножницы > бумага > камень
            if (challenger_choice == "камень" and opponent_choice == "ножницы") or \
               (challenger_choice == "ножницы" and opponent_choice == "бумага") or \
               (challenger_choice == "бумага" and opponent_choice == "камень"):
                winner_id = "challenger"
            else:
                winner_id = "opponent"
            
            # Получаем информацию о дуэли для обновления балансов
            duel = await get_duel_by_id(duel_id)
            if not duel:
                return False
            
            if winner_id == "challenger":
                winner_username = duel['challenger_username']
                # Возвращаем ставку вызывающему + выигрыш
                await db.execute("UPDATE users SET balance = balance + ? WHERE user_id = ?", 
                               (duel['bet_amount'] * 2, duel['challenger_id']))
            else:
                winner_username = duel['opponent_username_final']
                # Возвращаем ставку противнику + выигрыш
                await db.execute("UPDATE users SET balance = balance + ? WHERE user_id = ?", 
                               (duel['bet_amount'] * 2, duel['opponent_id']))
            
            await db.execute(
                "UPDATE duels SET status = 'completed', challenger_choice = ?, opponent_choice = ?, winner_id = ?, winner_username = ?, completed_date = CURRENT_TIMESTAMP WHERE id = ?",
                (challenger_choice, opponent_choice, winner_id, winner_username, duel_id)
            )
            await db.commit()
            return True
            
        except Exception as e:
            logger.error(f"Ошибка при завершении дуэли: {e}")
            return False

async def decline_duel(duel_id: int) -> bool:
    """Отклоняет дуэль"""
    async with aiosqlite.connect(DB_NAME) as db:
        try:
            await db.execute("UPDATE duels SET status = 'declined' WHERE id = ?", (duel_id,))
            await db.commit()
            return True
        except Exception as e:
            logger.error(f"Ошибка при отклонении дуэли: {e}")
            return False

async def mark_welcome_bonus_claimed(user_id: int):
    """Отметить, что пользователь получил приветственный бонус"""
    async with aiosqlite.connect(DB_NAME) as db:
        # Добавляем столбец welcome_bonus_claimed, если его нет
        try:
            await db.execute('ALTER TABLE users ADD COLUMN welcome_bonus_claimed BOOLEAN DEFAULT FALSE')
        except sqlite3.OperationalError:
            pass  # Столбец уже существует
        
        await db.execute('UPDATE users SET welcome_bonus_claimed = TRUE WHERE user_id = ?', (user_id,))
        await db.commit()

# Функции для реферальной системы
async def generate_referral_code(user_id: int) -> str:
    """Генерирует уникальный реферальный код для пользователя"""
    import secrets
    import string
    
    # Генерируем код из 8 символов
    code = ''.join(secrets.choice(string.ascii_uppercase + string.digits) for _ in range(8))
    
    async with aiosqlite.connect(DB_NAME) as db:
        # Проверяем уникальность
        cursor = await db.execute('SELECT user_id FROM users WHERE referral_code = ?', (code,))
        if await cursor.fetchone():
            # Если код уже существует, генерируем новый
            return await generate_referral_code(user_id)
        
        # Сохраняем код
        await db.execute('UPDATE users SET referral_code = ? WHERE user_id = ?', (code, user_id))
        await db.commit()
        return code

async def get_referral_code(user_id: int) -> str:
    """Получает реферальный код пользователя, создает если не существует"""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute('SELECT referral_code FROM users WHERE user_id = ?', (user_id,))
        row = await cursor.fetchone()
        
        if row and row[0]:
            return row[0]
        else:
            # Генерируем новый код
            return await generate_referral_code(user_id)

async def get_user_by_referral_code(referral_code: str, db: aiosqlite.Connection) -> Optional[dict]:
    """Получает пользователя по реферальному коду, используя существующее соединение."""
    db.row_factory = aiosqlite.Row
    cursor = await db.execute(
        "SELECT user_id, username FROM users WHERE referral_code = ?", 
        (referral_code,)
    )
    row = await cursor.fetchone()
    return dict(row) if row else None

async def add_referral(referrer_id: int, referred_id: int, db: aiosqlite.Connection) -> bool:
    """Добавляет реферальную связь, используя существующее соединение."""
    if referrer_id == referred_id:
        return False
    
    cursor = await db.execute("SELECT referrer_id FROM users WHERE user_id = ?", (referred_id,))
    if (await cursor.fetchone())[0]:
        return False

    await db.execute(
        "INSERT INTO referrals (referrer_id, referred_id) VALUES (?, ?)",
        (referrer_id, referred_id)
    )
    
    await db.execute(
        "UPDATE users SET referrer_id = ? WHERE user_id = ?", 
        (referrer_id, referred_id)
    )
    
    return True

async def get_referral_stats(user_id: int) -> dict:
    """Получает статистику рефералов пользователя"""
    async with aiosqlite.connect(DB_NAME) as db:
        # Получаем общую статистику
        cursor = await db.execute('''
            SELECT total_referrals, total_referral_earnings
            FROM users WHERE user_id = ?
        ''', (user_id,))
        row = await cursor.fetchone()
        
        if not row:
            return {}
        
        total_referrals = row[0] or 0
        total_earnings = row[1] or 0
        
        # Получаем список рефералов
        cursor = await db.execute('''
            SELECT u.user_id, u.username, u.nickname, r.total_earnings
            FROM referrals r
            JOIN users u ON r.referred_id = u.user_id
            WHERE r.referrer_id = ?
            ORDER BY r.registration_date DESC
        ''', (user_id,))
        
        referrals = []
        for ref_row in await cursor.fetchall():
            referrals.append({
                'user_id': ref_row[0],
                'username': ref_row[1],
                'nickname': ref_row[2],
                'total_earnings': ref_row[3] or 0
            })
        
        return {
            'total_referrals': total_referrals,
            'total_earnings': total_earnings,
            'referrals': referrals
        }

async def process_referral_earnings(referred_id: int, loss_amount: int):
    """Обрабатывает реферальные выплаты при проигрыше реферала."""
    if loss_amount <= 0:
        return
    
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute('SELECT referrer_id FROM users WHERE user_id = ?', (referred_id,))
        row = await cursor.fetchone()
        
        if not row or not row[0]:
            return
        
        referrer_id = row[0]
        referral_bonus = int(loss_amount * 0.5)
        
        if referral_bonus > 0:
            await db.execute(
                "UPDATE users SET balance = balance + ?, total_referral_earnings = total_referral_earnings + ? WHERE user_id = ?", 
                (referral_bonus, referral_bonus, referrer_id)
            )
            
            await db.execute(
                "UPDATE referrals SET total_earnings = total_earnings + ? WHERE referrer_id = ? AND referred_id = ?", 
                (referral_bonus, referrer_id, referred_id)
            )
            
            await db.commit()

# Функции для обязательных подписок
async def add_required_subscription(chat_id: str, chat_title: str, chat_type: str, chat_username: str = None, invite_link: str = None) -> bool:
    """Добавляет обязательную подписку со всеми данными."""
    async with aiosqlite.connect(DB_NAME) as db:
        try:
            await db.execute(
                '''
                INSERT INTO required_subscriptions (chat_id, chat_title, chat_type, chat_username, invite_link)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(chat_id) DO UPDATE SET
                    chat_title=excluded.chat_title,
                    chat_type=excluded.chat_type,
                    chat_username=excluded.chat_username,
                    invite_link=excluded.invite_link,
                    is_active=TRUE
                ''',
                (chat_id, chat_title, chat_type, chat_username, invite_link)
            )
            await db.commit()
            return True
        except Exception as e:
            logger.error(f"Ошибка при добавлении обязательной подписки: {e}")
            return False

async def remove_required_subscription(chat_id: str) -> bool:
    """Удаляет обязательную подписку"""
    async with aiosqlite.connect(DB_NAME) as db:
        try:
            await db.execute('DELETE FROM required_subscriptions WHERE chat_id = ?', (chat_id,))
            await db.commit()
            return True
        except Exception as e:
            logger.error(f"Ошибка при удалении обязательной подписки: {e}")
            return False

async def get_required_subscriptions() -> list:
    """Получает список обязательных подписок из базы данных."""
    async with aiosqlite.connect(DB_NAME) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute("SELECT chat_id, chat_title, chat_username, invite_link FROM required_subscriptions")
        rows = await cursor.fetchall()
        return [dict(row) for row in rows]

async def add_user_subscription(user_id: int, chat_id: str) -> bool:
    """Добавляет подписку пользователя на канал (для кэширования)."""
    async with aiosqlite.connect(DB_NAME) as db:
        try:
            await db.execute(
                'INSERT OR IGNORE INTO user_subscriptions (user_id, chat_id) VALUES (?, ?)',
                (user_id, chat_id)
            )
            await db.commit()
            return True
        except Exception as e:
            logger.error(f"Ошибка при добавлении подписки пользователя: {e}")
            return False

async def check_user_subscription_to_chat(user_id: int, chat_id: str) -> bool:
    """Проверяет, подписан ли пользователь на конкретный чат (из кэша)."""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute(
            'SELECT id FROM user_subscriptions WHERE user_id = ? AND chat_id = ?',
            (user_id, chat_id)
        )
        return await cursor.fetchone() is not None

async def add_deposit_record(user_id: int, amount: int):
    """Добавляет запись о пополнении."""
    async with aiosqlite.connect(DB_NAME) as db:
        await db.execute("INSERT INTO deposits (user_id, amount) VALUES (?, ?)", (user_id, amount))
        await db.commit()

async def add_withdrawal_record(user_id: int, amount: int):
    """Добавляет запись о выводе."""
    async with aiosqlite.connect(DB_NAME) as db:
        await db.execute("INSERT INTO withdrawals (user_id, amount) VALUES (?, ?)", (user_id, amount))
        await db.commit()

async def get_user_financial_stats(user_id: int) -> dict:
    """Получает финансовую статистику пользователя (депозиты и выводы)."""
    async with aiosqlite.connect(DB_NAME) as db:
        # Сумма депозитов
        cursor = await db.execute("SELECT SUM(amount) FROM deposits WHERE user_id = ?", (user_id,))
        total_deposits = (await cursor.fetchone())[0] or 0
        
        # Сумма выводов
        cursor = await db.execute("SELECT SUM(amount) FROM withdrawals WHERE user_id = ?", (user_id,))
        total_withdrawals = (await cursor.fetchone())[0] or 0
        
        return {
            "total_deposits": total_deposits,
            "total_withdrawals": total_withdrawals
        }

async def add_admin(user_id: int, added_by: int) -> bool:
    """Добавляет нового администратора."""
    async with aiosqlite.connect(DB_NAME) as db:
        try:
            await db.execute("INSERT INTO admins (user_id, added_by) VALUES (?, ?)", (user_id, added_by))
            await db.commit()
            return True
        except sqlite3.IntegrityError:
            return False # Уже админ

async def remove_admin(user_id: int) -> bool:
    """Удаляет администратора."""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("DELETE FROM admins WHERE user_id = ?", (user_id,))
        await db.commit()
        return cursor.rowcount > 0

async def get_admins() -> list:
    """Возвращает список ID администраторов."""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT user_id FROM admins")
        rows = await cursor.fetchall()
        return [row[0] for row in rows]

async def mark_user_subscribed_to_chat(user_id: int, chat_id: str) -> bool:
    """Отмечает, что пользователь подписан на чат"""
    return await add_user_subscription(user_id, chat_id)


async def is_first_deposit(user_id: int) -> bool:
    """Проверяет, является ли депозит первым для пользователя."""
    async with aiosqlite.connect(DB_NAME) as db:
        cursor = await db.execute("SELECT COUNT(*) FROM deposits WHERE user_id = ?", (user_id,))
        count = (await cursor.fetchone())[0]
        return count == 0

async def add_first_deposit_bonus(user_id: int, deposit_amount: int) -> int:
    """Начисляет бонус за первый депозит и записывает его в историю."""
    bonus_amount = min(int(deposit_amount * 0.2), 5)  # 20% от депозита, максимум 5 звезд
    if bonus_amount <= 0:
        return 0
        
    async with aiosqlite.connect(DB_NAME) as db:
        # Начисляем бонус
        await db.execute("UPDATE users SET balance = balance + ? WHERE user_id = ?", (bonus_amount, user_id))
        
        # Записываем в таблицу бонусов, чтобы он не был выдан снова
        await db.execute(
            "INSERT INTO bonuses (user_id, bonus_type, amount, description) VALUES (?, ?, ?, ?)",
            (user_id, 'first_deposit', bonus_amount, 'Бонус за первый депозит')
        )
        await db.commit()
        
    return bonus_amount
