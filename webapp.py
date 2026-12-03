"""Telegram Mini App bridge using the bot's existing SQLite balance."""
import hashlib
import hmac
import json
import os
import secrets
import time
from urllib.parse import parse_qsl

from aiohttp import web
from telegram import LabeledPrice
import database
import arcade
import advance
import payments
from config import TELEGRAM_TOKEN


def authenticate(init_data: str):
    try:
        pairs = parse_qsl(init_data, keep_blank_values=True, strict_parsing=True)
        data = dict(pairs)
        if len(data) != len(pairs):
            return None
        supplied = data.pop('hash')
        check = '\n'.join(f'{key}={value}' for key, value in sorted(data.items()))
        secret = hmac.new(b'WebAppData', TELEGRAM_TOKEN.encode(), hashlib.sha256).digest()
        actual = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
        auth_date = int(data['auth_date'])
        if not hmac.compare_digest(actual, supplied) or not 0 <= time.time() - auth_date <= 86400:
            return None
        user = json.loads(data['user'])
        if not isinstance(user, dict) or type(user.get('id')) is not int or user['id'] <= 0:
            return None
        return user
    except (ValueError, KeyError, TypeError, json.JSONDecodeError):
        return None


@web.middleware
async def auth(request, handler):
    if request.path.startswith('/api/') and not advance.owns(request.path):
        request['user'] = authenticate(request.headers.get('X-Telegram-Init-Data', ''))
        if not request['user']:
            raise web.HTTPUnauthorized()
    return await handler(request)


async def profile(request):
    user = request['user']
    await database.add_user_if_not_exists(user['id'], user.get('username'))
    return web.json_response({'balance': await database.get_user_balance(user['id']), 'user': user.get('first_name', '')})


async def invoice(request):
    if not payments.deposits_enabled():
        raise web.HTTPServiceUnavailable(text='Payments are disabled')
    try:
        data = await request.json()
        amount = data['amount']
        if type(amount) is not int or not 1 <= amount <= 10000:
            raise ValueError()
    except (ValueError, KeyError, TypeError):
        raise web.HTTPBadRequest(text='Invalid amount')
    user = request['user']
    await database.add_user_if_not_exists(user['id'], user.get('username'))
    payload = 'deposit-' + secrets.token_urlsafe(24)
    await database.create_deposit_order(payload, user['id'], amount)
    url = await request.app['bot'].create_invoice_link(title='Пополнение баланса', description=f'Пополнение на {amount} звёзд', payload=payload, currency='XTR', prices=[LabeledPrice('Звёзды', amount)], provider_token='')
    return web.json_response({'url': url})


async def start(application, *, practice=False):
    import player_services, wallet_requests, account_api
    player_services.init()
    await wallet_requests.init()
    await arcade.init()
    app = web.Application(middlewares=[auth], client_max_size=16 * 1024)
    app['bot'] = application.bot
    account_api.register(app, authenticate)
    app.router.add_get('/api/profile', profile)
    app.router.add_post('/api/invoice', invoice)
    async def game(request):
        try:
            body = await request.json() if request.method == 'POST' else {'action': 'status'}
        except ValueError:
            raise web.HTTPBadRequest()
        if not isinstance(body, dict):
            raise web.HTTPBadRequest()
        try:
            return web.json_response(await arcade.play(request['user']['id'], body))
        except arcade.GameError as error:
            return web.json_response({'error': str(error)}, status=409)

    async def history(request):
        return web.json_response(await arcade.history(request['user']['id']))

    async def recent_wins(request):
        return web.json_response(await arcade.recent_wins())

    app.router.add_get('/api/game', game)
    app.router.add_post('/api/game', game)
    app.router.add_get('/api/history', history)
    app.router.add_get('/api/recent-wins', recent_wins)
    async def index(request):
        return web.FileResponse(os.path.join(os.path.dirname(__file__), 'web', 'index.html'))
    app.router.add_get('/legacy', index)
    engine_path = os.getenv('ADVANCE_DB_PATH', database.DB_NAME + '.advance.sqlite3') if practice else database.DB_NAME
    engine = advance.Engine(engine_path, authenticate, application.bot,
                            advance.admin_ids_from_env(), os.getenv('ADVANCE_ENABLE_REAL_GIFTS') == '1',
                            practice=practice, live_wallet=not practice)
    advance.register(app, engine)
    application.bot_data['advance_engine'] = engine
    async def health(request):
        return web.json_response({'status': 'ok', 'wallet': 'practice' if practice else 'shared'})
    app.router.add_get('/healthz', health)
    async def ui_script(request):
        return web.FileResponse(os.path.join(os.path.dirname(__file__), 'web', 'arcade.js'))
    app.router.add_get('/arcade.js', ui_script)
    runner = web.AppRunner(app)
    await runner.setup()
    await web.TCPSite(runner, '0.0.0.0', int(os.getenv('PORT', '3000'))).start()
    application.bot_data['web_runner'] = runner


async def stop(application):
    task = application.bot_data.get("backup_task")
    if task:
        task.cancel()
        try:
            await task
        except __import__("asyncio").CancelledError:
            pass
    runner = application.bot_data.get('web_runner')
    if runner:
        await runner.cleanup()
