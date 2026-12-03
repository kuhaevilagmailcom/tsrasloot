import asyncio
import json
import secrets
from aiohttp import web
import database
import player_services as service
import wallet_requests
from config import ADMIN_IDS

async def admin_allowed(uid):
    return uid in ADMIN_IDS or uid in await database.get_admins()

async def execute(uid,body):
    action=body.get('action','profile')
    if action=='profile': return service.profile(uid)
    if action=='preview':
        with service.closing(service.connection()) as db: return service.preview(db,uid,body.get('code'))
    if action=='activate': return service.activate(uid,body.get('code'))
    if action=='records': return service.records(uid,body.get('kind'),body.get('page',0))
    if action=='withdraw':
        methods=json.loads(__import__('os').getenv('WITHDRAWAL_METHODS','{"manual":"Ручная выплата, комиссия 0"}'))
        if body.get('method') not in methods: raise ValueError('Выберите способ вывода')
        return await wallet_requests.create(uid,body.get('key'),body.get('amount'),body['method'],body.get('details'))
    if action=='methods': return json.loads(__import__('os').getenv('WITHDRAWAL_METHODS','{"manual":"Ручная выплата, комиссия 0"}'))
    if action=='ticket': return {'id':service.ticket(uid,body.get('text'),body.get('payment'))}
    if not await admin_allowed(uid): raise ValueError('Нет доступа')
    if action=='create_promo': service.create_code(uid,body); return {'success':True}
    if action=='disable_promo':
        with service.closing(service.connection()) as db,db:
            db.execute('UPDATE promo_codes SET enabled=0 WHERE code=?',(str(body.get('code')).upper(),))
            service.audit(db,uid,action,body)
        return {'success':True}
    if action=='withdraw_status':
        result=await wallet_requests.transition(int(body['id']),uid,body['status'])
        return result
    if action=='reply':
        text=body.get('text','')
        if not isinstance(text,str) or not 1<=len(text)<=2000: raise ValueError('Ответ до 2000 символов')
        with service.closing(service.connection()) as db,db:
            row=db.execute('SELECT user_id FROM support_tickets WHERE id=?',(int(body['id']),)).fetchone()
            if not row: raise ValueError('Обращение не найдено')
            db.execute('INSERT INTO support_messages(ticket_id,actor,body,created) VALUES(?,?,?,?)',(int(body['id']),uid,text,int(service.time.time())))
            db.execute('UPDATE support_tickets SET status=? WHERE id=?',(body.get('status','answered'),int(body['id'])))
            service.audit(db,uid,action,{'id':body['id']})
            return {'user_id':row[0],'message':text}
    if action=='admin_list':
        tables={'promos':'promo_codes','withdrawals':'wallet_withdrawal_requests','support':'support_tickets','payments':'deposit_orders','audit':'service_audit','games':'practice_games'}
        table=tables.get(body.get('kind'))
        if not table: raise ValueError('Неизвестный раздел')
        where=[];args=[]
        with service.closing(service.connection()) as db:
            cols={r[1] for r in db.execute('PRAGMA table_info('+table+')')}
            target=body.get('user')
            if target:
                if not str(target).isdecimal():
                    row=db.execute('SELECT user_id FROM users WHERE lower(username)=lower(?)',(str(target).lstrip('@'),)).fetchone()
                    if not row:return []
                    target=row[0]
                field='uid' if table=='practice_games' else 'user_id'
                if field in cols:where.append(field+'=?');args.append(int(target))
            if body.get('status') and 'status' in cols:where.append('status=?');args.append(body['status'])
            for bound,operator in [('from','>='),('to','<=')]:
                if body.get(bound) and 'created' in cols:where.append('created'+operator+'?');args.append(int(body[bound]))
            sql='SELECT * FROM '+table+(' WHERE '+' AND '.join(where) if where else '')+' ORDER BY rowid DESC LIMIT 15 OFFSET ?'
            return [dict(r) for r in db.execute(sql,(*args,max(0,int(body.get('page',0)))*15))]
    raise ValueError('Неизвестное действие')

def register(app,authenticate):
    async def endpoint(request):
        user=authenticate(request.headers.get('X-Telegram-Init-Data',''))
        if not user: raise web.HTTPUnauthorized()
        try:
            body=await request.json()
            if not isinstance(body,dict):raise ValueError('Некорректный запрос')
            result=await execute(user['id'],body)
            if body.get('action')=='reply':
                await request.app['bot'].send_message(chat_id=result['user_id'],text=result['message'])
            if body.get('action')=='withdraw_status':
                await request.app['bot'].send_message(chat_id=result['user_id'],text=f"Заявка №{result['id']}: {result['status']}")
            return web.json_response(result)
        except (ValueError,KeyError,TypeError,__import__('sqlite3').IntegrityError) as error:
            return web.json_response({'error':str(error)},status=400)
    app.router.add_post('/account',endpoint)
