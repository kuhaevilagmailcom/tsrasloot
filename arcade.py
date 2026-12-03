import json
import math
import secrets
import time

import aiosqlite
import database

GAMES = {'orbit', 'vault', 'summit', 'pressure', 'curling', 'tide'}
RNG = secrets.SystemRandom()


class GameError(ValueError):
    pass


async def init():
    async with aiosqlite.connect(database.DB_NAME) as db:
        await db.execute("""CREATE TABLE IF NOT EXISTS arcade_rounds (
            id INTEGER PRIMARY KEY, uid INTEGER NOT NULL, game TEXT NOT NULL,
            bet INTEGER NOT NULL, state TEXT NOT NULL, payout INTEGER,
            started INTEGER NOT NULL DEFAULT (unixepoch()))""")
        await db.execute('CREATE UNIQUE INDEX IF NOT EXISTS arcade_active ON arcade_rounds(uid) WHERE payout IS NULL')
        await db.commit()


def seeded(game, option):
    state = {'opened': [], 'multiplier': 1}
    if game == 'vault':
        if option not in (3, 5, 8, 12):
            raise GameError('Выберите число ловушек')
        state['traps'] = RNG.sample(range(25), option)
    elif game == 'summit':
        state['traps'] = [RNG.randrange(3) for _ in range(10)]
    elif game in ('tide', 'curling'):
        levels = (2, 4, 8) if game == 'tide' else (2, 3, 5, 8, 10)
        if type(option) is not int or not 0 <= option < len(levels):
            raise GameError('Выберите уровень')
        state['target'] = levels[option]
    elif game == 'pressure':
        state['limit'] = 1 + int(-math.log(max(RNG.random(), 1e-10)) * 4)
    elif game == 'orbit':
        state['limit'] = int(100 * min(25, 0.96 / max(RNG.random(), 1e-10))) / 100
        state['launch'] = time.time() + 2
    return state


def settle(game, state, action, pick):
    opened = state['opened']
    if game == 'orbit':
        lift = time.time() - state['launch']
        multiplier = round(math.exp(min(18, max(0, lift)) * 0.18), 2)
        if multiplier >= state['limit'] and lift >= 0:
            state['multiplier'] = state['limit']
            return 0
        if action == 'collect' and lift >= 0:
            state['multiplier'] = multiplier
            return multiplier
        if action != 'status':
            raise GameError('Дождитесь старта')
        return None
    if action == 'collect' and opened and game in ('vault', 'summit', 'pressure'):
        return state['multiplier']
    if action != 'play':
        raise GameError('Сначала сделайте ход')
    if game == 'vault':
        if type(pick) is not int or not 0 <= pick < 25 or pick in opened:
            raise GameError('Выберите закрытый сектор')
        opened.append(pick)
        if pick in state['traps']:
            return 0
        safe = 25 - len(state['traps'])
        state['multiplier'] = 0.96 * math.comb(25, len(opened)) / math.comb(safe, len(opened))
        return state['multiplier'] if safe == len(opened) else None
    if game == 'summit':
        if type(pick) is not int or not 0 <= pick < 3:
            raise GameError('Выберите маршрут')
        trap = state['traps'][len(opened)]
        opened.append(pick)
        if pick == trap:
            return 0
        state['multiplier'] = 0.96 * 1.5 ** len(opened)
        return state['multiplier'] if len(opened) == 10 else None
    if game == 'pressure':
        opened.append(len(opened))
        if len(opened) >= state['limit']:
            return 0
        state['multiplier'] = round(1.26 ** len(opened), 2)
        return state['multiplier'] if len(opened) == 10 else None
    target = state['target']
    state['multiplier'] = target
    return target if RNG.random() < 0.96 / target else 0


def view(row):
    if row is None:
        return None
    state = json.loads(row['state'])
    return {key: row[key] for key in ('id', 'game', 'bet', 'payout')} | {
        'opened': state['opened'], 'multiplier': state['multiplier'],
        'launch': state.get('launch'), 'target': state.get('target'),
    }


async def play(uid, data):
    action = data.get('action')
    async with aiosqlite.connect(database.DB_NAME, timeout=15) as db:
        db.row_factory = aiosqlite.Row
        await db.execute('BEGIN IMMEDIATE')
        cursor = await db.execute('SELECT * FROM arcade_rounds WHERE uid=? AND payout IS NULL', (uid,))
        row = await cursor.fetchone()
        if row and row['game'] == 'orbit' and action in ('status', 'start'):
            state = json.loads(row['state'])
            if settle('orbit', state, 'status', None) == 0:
                await db.execute('UPDATE arcade_rounds SET state=?, payout=0 WHERE id=?', (json.dumps(state), row['id']))
                cursor = await db.execute('SELECT * FROM arcade_rounds WHERE id=?', (row['id'],))
                row = await cursor.fetchone()
        if action == 'start':
            if row and row['payout'] is None:
                raise GameError('Завершите активный раунд')
            game, bet = data.get('game'), data.get('bet')
            if not isinstance(game, str) or game not in GAMES or type(bet) is not int or not 1 <= bet <= 10000:
                raise GameError('Проверьте игру и сумму ставки')
            state = seeded(game, data.get('option'))
            cursor = await db.execute('UPDATE users SET balance=balance-? WHERE user_id=? AND balance>=?', (bet, uid, bet))
            if cursor.rowcount != 1:
                raise GameError('Недостаточно звёзд')
            cursor = await db.execute('INSERT INTO arcade_rounds(uid,game,bet,state) VALUES(?,?,?,?)', (uid, game, bet, json.dumps(state)))
            cursor = await db.execute('SELECT * FROM arcade_rounds WHERE id=?', (cursor.lastrowid,))
            row = await cursor.fetchone()
        elif action != 'status':
            if not row or row['id'] != data.get('id') or row['payout'] is not None:
                raise GameError('Этот раунд завершён')
            state = json.loads(row['state'])
            if len(state['opened']) != data.get('step'):
                raise GameError('Этот ход уже обработан')
            multiplier = settle(row['game'], state, action, data.get('pick'))
            payout = None if multiplier is None else math.floor(row['bet'] * multiplier + 1e-9)
            await db.execute('UPDATE arcade_rounds SET state=?, payout=? WHERE id=?', (json.dumps(state), payout, row['id']))
            if payout:
                await db.execute('UPDATE users SET balance=balance+? WHERE user_id=?', (payout, uid))
            cursor = await db.execute('SELECT * FROM arcade_rounds WHERE id=?', (row['id'],))
            row = await cursor.fetchone()
        cursor = await db.execute('SELECT balance FROM users WHERE user_id=?', (uid,))
        user = await cursor.fetchone()
        await db.commit()
        return {'round': view(row), 'balance': user[0] if user else 0}


async def history(uid):
    async with aiosqlite.connect(database.DB_NAME) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute('SELECT game, bet, payout FROM arcade_rounds WHERE uid=? AND payout IS NOT NULL ORDER BY id DESC LIMIT 25', (uid,))
        return [dict(row) for row in await cursor.fetchall()]


async def recent_wins():
    async with aiosqlite.connect(database.DB_NAME) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            'SELECT game, bet, payout FROM arcade_rounds WHERE payout > bet ORDER BY id DESC LIMIT 5'
        )
        return [dict(row) for row in await cursor.fetchall()]
