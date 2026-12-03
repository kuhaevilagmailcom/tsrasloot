"""Private bot account and administrative workflows."""
import html
import json
import secrets
from datetime import datetime, timedelta, timezone
from telegram import InlineKeyboardMarkup
from telegram.error import BadRequest
from telegram.ext import CommandHandler, CallbackQueryHandler, MessageHandler, ApplicationHandlerStop, filters
import account_api as api
import bot_views as views
import bot_icons as icons
import player_services as service
import database
import bot_sessions
import contextvars
import asyncio
import test_coins

CURRENT_CONTEXT=contextvars.ContextVar("account_context",default=None)

TZ=timezone(timedelta(hours=5))
def esc(value):return html.escape(str(value))
def kb(rows):
    context=CURRENT_CONTEXT.get()
    token=secrets.token_hex(4)
    if context is not None:context.user_data['account_view']=token
    prepared=[]
    for row in rows:
        buttons=[]
        for item in row:
            label,data,*rest=item
            if data and data.startswith('svc:'):
                data='sv2:'+token+':'+data[4:]
            buttons.append(icons.button(label,data,*rest))
        prepared.append(buttons)
    return InlineKeyboardMarkup(prepared)
BACK=[[('Назад','svc:home','back')]]
def state(context,**kwargs):context.user_data['account_flow']=kwargs
def clear(context):
    context.user_data.pop('account_flow',None)
    context.user_data.pop('account_confirm',None)
async def show(update,text,rows=None):
    markup=kb(rows or BACK)
    try:
        if update.callback_query:await update.callback_query.edit_message_text(text,reply_markup=markup,parse_mode='HTML')
        else:await update.effective_message.reply_text(text,reply_markup=markup,parse_mode='HTML')
    except BadRequest as error:
        if 'not modified' in str(error).lower():return
        if icons.ENABLED and 'emoji' in str(error).lower():
            icons.ENABLED=False
            return await show(update,text,rows)
        raise
async def home(update,context):
    clear(context);uid=update.effective_user.id
    context.user_data.pop('admin_state',None)
    context.user_data.pop('game_user_id',None)
    data=service.profile(uid)
    rows=[[('Играть','play','game'),('Mini App',None,'game',__import__('os').getenv('MINI_APP_LINK','https://t.me/lootstarssbot/lootstars'))],
          [('Пополнить','deposit','balance'),('Вывести','svc:withdraw','withdraw')],
          [('Промокод','svc:promo','promo'),('История','svc:history','history')],
          [('Бонусы','bonuses','promo'),('Поддержка','svc:tickets','support')],
          [('Правила','rules','history')]]
    if await api.admin_allowed(uid):rows.append([('Админ-панель','svc:admin','admin')])
    await show(update,f"<b>LOOT STARS</b>\n\nБаланс <b>{data['balance']} ⭐</b>\nВ заявках {data['reserved']} ⭐\nОсталось отыграть {data['remaining']} ⭐",rows)

async def require_admin(uid):
    if not await api.admin_allowed(uid):raise ValueError('Доступ только администратору')

async def ask(update,context,step,text,**data):
    state(context,step=step,**data)
    await show(update,text)

async def confirmation(update,context,body,text):
    token=secrets.token_hex(8)
    context.user_data['account_confirm']={'token':token,'body':body}
    await show(update,text,[[('Подтвердить','svc:confirm:'+token,'confirm')]]+BACK)

async def notify(context,uid,text):
    try:await context.bot.send_message(chat_id=uid,text=text)
    except Exception:__import__('logging').getLogger(__name__).warning('Notification unavailable for user %s',uid)

async def admin_menu(update,context):
    await require_admin(update.effective_user.id);clear(context)
    rows=[[(label,'svc:list:'+kind,'history')] for kind,label in views.KINDS.items()]
    rows += [[('Найти игрока','svc:user','search'),('Создать промокод','svc:create','promo')],
             [('Тестовые монеты','svc:test_coins','balance')]]+BACK
    await show(update,'<b>Управление LOOT STARS</b>\nВыбери раздел.',rows)

async def test_coin_menu(update,context):
    await require_admin(update.effective_user.id)
    clear(context)
    data=await asyncio.to_thread(test_coins.settings)
    enabled=bool(data['enabled'])
    await show(update,
        '<b>Тестовые монеты</b>\n\n'
        f"Сумма: <b>{data['amount']} ⭐</b>\nАвтовыдача: <b>{'включена' if enabled else 'выключена'}</b>\n\n"
        'При /start каждый игрок получает сумму один раз за включение. '
        'Повторный вход и перезапуск не начисляют её заново. '
        'Выключение и новое включение начинают новую выдачу.\n\n'
        '«Выдать всем сейчас» отдельно начисляет сумму всем существующим игрокам. '
        'Монеты попадают в общий игровой баланс бота и Mini App.',
        [[('Изменить сумму','svc:test_amount','balance')],
         [('Выключить автовыдачу' if enabled else 'Включить автовыдачу','svc:test_toggle','confirm')],
         [('Выдать всем сейчас','svc:test_all','balance')],
         [('Админ-панель','svc:admin','admin')]]+BACK)

async def listing(update,context,kind,admin=False,page=0):
    uid=update.effective_user.id
    if admin:await require_admin(uid)
    query=context.user_data.get('account_filters',{}) if admin else {}
    rows=views.list_rows(kind,None if admin else uid,query,page)
    context.user_data['account_list']={'kind':kind,'admin':admin,'page':page}
    links=[];lines=[f"<b>{views.KINDS[kind]}</b> · страница {page+1}"]
    if query:lines.append('Фильтры: '+esc(', '.join(f'{k}={v}' for k,v in query.items())))
    tokens={}
    for index,row in enumerate(rows[:6]):
        token=secrets.token_hex(4);tokens[token]={'kind':kind,'key':row['id'],'admin':admin}
        value=row.get('amount', '')
        status=views.LABELS.get(row.get('status'),row.get('status',''))
        lines.append(f"\n{index+1}. {esc(row.get('game',row['id']))} · {esc(value)} {'⭐' if value!='' else ''}\n{esc(status)} · {views.stamp(row.get('created'))}")
        if kind=='games':
            payout=row.get('payout')
            lines.append('Выплата: '+(str(payout)+' ⭐' if payout is not None else 'раунд продолжается'))
        if kind!='games':links.append([(f"Открыть {index+1}",'svc:detail:'+token,'history')])
    context.user_data['account_rows']=tokens
    if not rows:lines.append('\nЗаписей нет.')
    nav=[]
    if page:nav.append(('‹ Назад','svc:page:'+str(page-1),'back'))
    if len(rows)>6:nav.append(('Далее ›','svc:page:'+str(page+1),'history'))
    if nav:links.append(nav)
    if admin:links.append([('Фильтры','svc:filters','search'),('Сбросить','svc:reset','back')])
    links+=BACK
    await show(update,'\n'.join(lines),links)

async def detail(update,context,entry):
    uid=update.effective_user.id;kind=entry['kind'];key=entry['key'];admin=entry['admin']
    if admin:await require_admin(uid)
    data=views.detail(kind,key,None if admin else uid)
    context.user_data['account_detail']=entry
    if kind=='support':
        text=f"<b>Обращение №{data['id']}</b>\n{views.LABELS.get(data['status'],data['status'])}\n"
        if data.get('payment_info'):text+=f"Платёж {data['payment_info']['amount']} ⭐ · "+('Оплачен' if data['payment_info']['paid'] else 'Ожидает')+'\n'
        for message in data['messages']:
            author='Игрок' if message['actor']==data['user_id'] else 'Поддержка'
            text+=f"\n<b>{author}</b> · {views.stamp(message['created'])}\n{esc(message['body'][:250])}\n"
        rows=[[('Ответить','svc:answer','support')]]
        if admin:rows.append([('Закрыть','svc:close_ticket','confirm')])
    elif kind=='withdrawals':
        text=f"<b>Заявка №{data['id']}</b>\nИгрок {data['user_id']}\nСумма <b>{data['amount']} ⭐</b>\n{esc(data['method'])}\n{esc(data['details'])}\n{views.LABELS.get(data['status'],data['status'])}"
        for event in data['events'][-5:]:
            text+=f"\n{views.stamp(event['created_at'])} · {views.LABELS.get(event['action'],event['action'])}"
        rows=[]
        if admin and data['status'] in ('pending','processing'):
            if data['status']=='pending':rows.append([('Взять в работу','svc:status:processing','admin')])
            rows.append([('Выплата выполнена','svc:status:paid','confirm'),('Отклонить','svc:status:rejected','back')])
    elif kind=='promos':
        text=promo_text(data)+f"\nАктиваций {data['activations']} / {data['quota']}\n"+('Активен' if data['enabled'] else 'Отключён')
        rows=[[('Отключить','svc:disable','back')]] if admin and data['enabled'] else []
    elif kind=='payments':
        text=f"<b>Платёж</b>\n{esc(data['payload'])}\nИгрок {data['user_id']}\n{data['amount']} ⭐ · "+('Оплачен' if data['paid'] else 'Ожидает')
        if data.get('charge_id'):text+='\nТранзакция: '+esc(data['charge_id'])
        text+='\n'+views.stamp(data.get('created_at'))
        rows=[]
    else:text=f"<b>Действие</b>\n{esc(data['action'])}\nАдминистратор {data['actor']}\n{esc(data['details'])}";rows=[]
    if admin and data.get('user_id'):rows.append([('Карточка игрока','svc:card:'+str(data['user_id']),'profile')])
    await show(update,text[:3900],rows+BACK)

def promo_text(p):
    reward=f"{p['value']} ⭐" if p['kind']=='fixed' else f"+{p['value']}% к следующему пополнению, максимум {p['cap']} ⭐"
    return f"<b>{esc(p['code'])}</b>\n{reward}\nОтыгрыш ×{p['wager']}\nДо {datetime.fromtimestamp(p['expires'],TZ).strftime('%d.%m.%Y %H:%M')} (Екб)"

async def card(update,context,value):
    await require_admin(update.effective_user.id)
    data=views.user_card(value)
    context.user_data['account_filters']={'user':str(data['user_id'])}
    await show(update,f"<b>Игрок {data['user_id']}</b>\n@{esc(data['username'] or '—')}\nБаланс {data['balance']} ⭐\nРезерв {data['reserved']} ⭐\nОтыгрыш {data['remaining']} ⭐",
        [[(label,'svc:list:'+kind,'history')] for kind,label in [('payments','Пополнения'),('games','Ставки'),('withdrawals','Заявки'),('support','Обращения')]]+BACK)

async def dispatch(update,context,action):
    uid=update.effective_user.id
    if not action.startswith(('method:','promo_type:','confirm:')):
        clear(context)
    if action=='home':return await home(update,context)
    if action=='admin':return await admin_menu(update,context)
    if action=='test_coins':return await test_coin_menu(update,context)
    if action in ('test_amount','test_toggle','test_all'):
        await require_admin(uid)
        data=await asyncio.to_thread(test_coins.settings)
        snapshot={k:data[k] for k in ('amount','campaign','enabled')}
        if action=='test_amount':
            return await ask(update,context,'test_amount','<b>Сумма тестовой выдачи</b>\nВведи целое число от 1 до 1 000 000.\nПосле изменения автовыдача выключится — включи её, когда будешь готов.',snapshot=snapshot)
        body={'action':action,'key':secrets.token_hex(16),**snapshot}
        if action=='test_all':
            prompt=f"Начислить <b>{data['amount']} ⭐ каждому</b> существующему игроку?\nЭто отдельное начисление на общий игровой баланс."
        else:
            prompt=('Выключить автовыдачу? Уже начисленные монеты сохранятся.' if data['enabled'] else
                    f"Включить выдачу <b>{data['amount']} ⭐</b> каждому игроку при /start?\nЭто новый запуск выдачи, включая игроков, получавших её раньше.")
        return await confirmation(update,context,body,prompt)
    if action=='history':
        return await show(update,'<b>Твоя история</b>',[[(label,'svc:my:'+kind,'history')] for kind,label in views.KINDS.items() if kind not in ('promos','audit')]+BACK)
    if action=='tickets':
        return await show(update,'<b>Поддержка по оплате</b>\nСоздай обращение или продолжи переписку.',[[('Новое обращение','svc:new_ticket','support')],[('Мои обращения','svc:my:support','history')]]+BACK)
    if action.startswith(('list:','my:')):
        return await listing(update,context,action.split(':')[1],action.startswith('list:'))
    if action.startswith('page:'):
        current=context.user_data.get('account_list')
        if not current:raise ValueError('Открой список заново')
        return await listing(update,context,current['kind'],current['admin'],max(0,int(action[5:])))
    if action=='reset':
        context.user_data['account_filters']={}
        current=context.user_data['account_list'];return await listing(update,context,current['kind'],current['admin'])
    if action=='filters':
        await require_admin(uid)
        return await show(update,'<b>Фильтры списка</b>',[[('Игрок','svc:filter:user','search'),('Период','svc:filter:date','history')],[('Статус','svc:filter:status','history')]]+BACK)
    if action.startswith('filter:'):
        await require_admin(uid);field=action.split(':')[1]
        if field=='status':
            statuses=['pending','paid','active','won','lost','processing','rejected','open','answered','closed','enabled','disabled']
            return await show(update,'Выбери статус.',[[(views.LABELS[x],'svc:filter_status:'+x,'history')] for x in statuses]+BACK)
        return await ask(update,context,'filter_'+field,'Введи Telegram ID или @username.' if field=='user' else 'Введи период: 01.12.2026 31.12.2026. Часовой пояс — Екатеринбург.')
    if action.startswith('filter_status:'):
        await require_admin(uid);context.user_data.setdefault('account_filters',{})['status']=action.split(':')[1]
        current=context.user_data['account_list'];return await listing(update,context,current['kind'],True)
    if action.startswith('detail:'):
        entry=context.user_data.get('account_rows',{}).get(action[7:])
        if not entry:raise ValueError('Открой список заново')
        return await detail(update,context,entry)
    if action.startswith('card:'):return await card(update,context,action[5:])
    if action=='user':
        await require_admin(uid);return await ask(update,context,'user','Введи Telegram ID или @username.')
    if action=='promo':return await ask(update,context,'promo','<b>Промокод</b>\nВведи код, чтобы посмотреть условия.')
    if action=='withdraw':
        data=service.profile(uid)
        if data['remaining']:raise ValueError(f"Осталось отыграть {data['remaining']} ⭐")
        return await ask(update,context,'amount',f"<b>Вывод</b>\nДоступно {data['balance']} ⭐\nВведи сумму от 100 ⭐.")
    if action.startswith('method:'):
        flow=context.user_data.get('account_flow',{})
        methods=await api.execute(uid,{'action':'methods'})
        keys=flow.get('methods',[])
        index=int(action[7:])
        if index>=len(keys):raise ValueError('Выбери способ заново')
        method=keys[index]
        return await ask(update,context,'details','Введи реквизиты или способ связи.',amount=flow['amount'],method=method,method_title=methods[method])
    if action=='new_ticket':
        payments=service.records(uid,'payments')
        context.user_data['ticket_payments']=payments
        rows=[[(f"{p['amount']} ⭐ · "+views.LABELS[p['status']],'svc:ticketpay:'+str(i),'balance')] for i,p in enumerate(payments[:8])]
        return await show(update,'Выбери платёж для обращения.',rows+[[('Без привязки','svc:ticketpay:none','support')]]+BACK)
    if action.startswith('ticketpay:'):
        payment=None if action.endswith(':none') else context.user_data['ticket_payments'][int(action.split(':')[1])]['id']
        return await ask(update,context,'ticket','Опиши проблему одним сообщением. До 2000 символов.',payment=payment)
    if action=='answer':
        entry=context.user_data['account_detail']
        return await ask(update,context,'answer','Введи сообщение для переписки.',entry=entry)
    if action=='close_ticket':
        await require_admin(uid)
        entry=context.user_data['account_detail']
        return await confirmation(update,context,{'action':'ticket_close','id':entry['key']},'Закрыть обращение?')
    if action.startswith('status:'):
        await require_admin(uid);entry=context.user_data['account_detail'];status=action.split(':')[1]
        data=views.detail('withdrawals',entry['key'])
        text=f"Заявка №{data['id']} · {data['amount']} ⭐\n"+({'paid':'Подтверди, что выплата фактически выполнена.','rejected':'Отклонить и вернуть резерв игроку?','processing':'Взять заявку в работу?'}[status])
        return await confirmation(update,context,{'action':'withdraw_status','id':data['id'],'status':status},text)
    if action=='disable':
        await require_admin(uid);entry=context.user_data['account_detail']
        return await confirmation(update,context,{'action':'disable_promo','code':entry['key']},'Отключить новые активации промокода?')
    if action=='create':
        await require_admin(uid);return await ask(update,context,'create_code','<b>Новый промокод</b>\nВведи название: 3–32 латинские буквы, цифры, _ или -.',draft={})
    if action.startswith('promo_type:'):
        await require_admin(uid)
        draft=context.user_data['account_flow']['draft'];draft['kind']=action.split(':')[1]
        return await ask(update,context,'create_value','Введи количество звёзд.' if draft['kind']=='fixed' else 'Введи процент бонуса от 1 до 100.',draft=draft)
    if action.startswith('confirm:'):
        confirm=context.user_data.get('account_confirm')
        if not confirm or confirm['token']!=action.split(':')[1]:raise ValueError('Подтверждение устарело')
        # Consume before waiting on any remote API, so repeated presses cannot execute again.
        context.user_data.pop('account_confirm',None)
        body=confirm['body']
        if body['action'].startswith('test_'):
            await require_admin(uid)
            count=await asyncio.to_thread(test_coins.execute,uid,body)
            suffix=f"\nНачислено {count} игрокам." if body['action']=='test_all' else ''
            clear(context)
            return await show(update,'<b>Готово</b>\nНастройки сохранены.'+suffix,
                              [[('Тестовые монеты','svc:test_coins','balance')]]+BACK)
        elif body['action']=='ticket_close':
            await require_admin(uid)
            with service.closing(service.connection()) as db,db:
                row=db.execute('SELECT user_id FROM support_tickets WHERE id=?',(body['id'],)).fetchone()
                if not row:raise ValueError('Обращение не найдено')
                db.execute("UPDATE support_tickets SET status='closed' WHERE id=?",(body['id'],))
                service.audit(db,uid,'ticket_closed',body)
            await notify(context,row[0],f"Обращение №{body['id']} закрыто.")
        else:
            result=await api.execute(uid,body)
            if body['action']=='withdraw_status':await notify(context,result['user_id'],f"Заявка №{result['id']}: {views.LABELS[result['status']]}")
        clear(context)
        return await show(update,'<b>Готово</b>\nИзменения сохранены.')
    raise ValueError('Открой меню заново')

async def callback(update,context):
    if not update.effective_chat or update.effective_chat.type!='private':return
    query=update.callback_query
    raw=query.data
    if raw.startswith('sv2:'):
        _,version,action=raw.split(':',2)
        if version!=context.user_data.get('account_view') and action!='home':
            await query.answer("Это старое меню. Открой /account заново.",show_alert=True)
            raise ApplicationHandlerStop
    else:
        action=raw[4:]
        if action not in ('home','admin','history','tickets','promo','withdraw'):
            await query.answer("Открой /account заново.",show_alert=True)
            raise ApplicationHandlerStop
    await query.answer()
    try:await dispatch(update,context,action)
    except (ValueError,KeyError,IndexError) as error:await show(update,esc(str(error)))
    raise ApplicationHandlerStop

async def text(update,context):
    flow=context.user_data.get('account_flow')
    if not flow or update.effective_chat.type!='private':return
    uid=update.effective_user.id;raw=update.effective_message.text.strip();step=flow['step']
    try:
        if step.startswith(('create_','filter_','test_')) or step=='user':await require_admin(uid)
        if step=='test_amount':
            amount=int(raw)
            if not 1<=amount<=1000000:raise ValueError('Сумма от 1 до 1 000 000')
            await confirmation(update,context,{'action':'test_amount','key':secrets.token_hex(16),
                               'value':amount,**flow['snapshot']},
                               f'Сохранить сумму <b>{amount} ⭐</b>?\nАвтовыдача будет выключена до следующего включения.')
        elif step=='user':clear(context);await card(update,context,raw)
        elif step.startswith('filter_'):
            values=context.user_data.setdefault('account_filters',{})
            if step=='filter_user':values['user']=raw
            else:
                start,end=raw.split()
                first=datetime.strptime(start,'%d.%m.%Y').replace(tzinfo=TZ)
                last=datetime.strptime(end,'%d.%m.%Y').replace(tzinfo=TZ)+timedelta(days=1,seconds=-1)
                if first>last:raise ValueError('Дата начала позже окончания')
                values.update({'from':int(first.timestamp()),'to':int(last.timestamp())})
            clear(context);current=context.user_data['account_list'];await listing(update,context,current['kind'],True)
        elif step=='promo':
            with service.closing(service.connection()) as db:p=service.preview(db,uid,raw)
            clear(context);await confirmation(update,context,{'action':'activate','code':p['code']},promo_text(p))
        elif step=='amount':
            amount=int(raw)
            if amount<100 or amount>service.profile(uid)['balance']:raise ValueError('Минимальный вывод 100 ⭐. Проверь доступный баланс.')
            methods=await api.execute(uid,{'action':'methods'})
            state(context,step='method',amount=amount,methods=list(methods))
            await show(update,'Выбери способ вывода. Условия указаны на кнопках.',[[(title,'svc:method:'+str(i),'withdraw')] for i,title in enumerate(methods.values())]+BACK)
        elif step=='details':
            if not 1<=len(raw)<=500:raise ValueError('Реквизиты до 500 символов')
            body={'action':'withdraw','amount':flow['amount'],'method':flow['method'],'details':raw,'key':secrets.token_urlsafe(24)}
            clear(context);await confirmation(update,context,body,f"<b>Проверь заявку</b>\n{body['amount']} ⭐\n{esc(flow['method_title'])}\n{esc(raw)}\n\nСумма будет зарезервирована.")
        elif step=='ticket':
            tid=service.ticket(uid,raw,flow.get('payment'));clear(context)
            from config import ADMIN_IDS
            for target_admin in ADMIN_IDS:
                await notify(context,target_admin,f"Новое обращение №{tid} от игрока {uid}.")
            await show(update,f"Обращение <b>№{tid}</b> принято.\nПродолжить переписку можно в разделе поддержки.")
        elif step=='answer':
            entry=flow['entry'];admin=entry['admin']
            if admin:await require_admin(uid)
            target=views.add_message(uid,entry['key'],raw,admin)
            clear(context)
            if admin:await notify(context,target,f"Ответ по обращению №{entry['key']}:\n{raw}")
            else:
                from config import ADMIN_IDS
                for target_admin in ADMIN_IDS:await notify(context,target_admin,f"Новое сообщение по обращению №{entry['key']}.")
            await detail(update,context,entry)
        elif step.startswith('create_'):
            draft=flow['draft']
            if step=='create_code':
                import re
                if not re.fullmatch('[A-Za-z0-9_-]{3,32}',raw):raise ValueError('Название: 3–32 латинские буквы, цифры, _ или -')
                draft['code']=raw.upper();state(context,step='create_type',draft=draft)
                await show(update,'Выбери награду.',[[('Звёзды','svc:promo_type:fixed','balance'),('Бонус к депозиту','svc:promo_type:deposit','promo')]]+BACK)
            elif step=='create_value':
                value=int(raw)
                if not 1<=value<=(100 if draft['kind']=='deposit' else 1000000):raise ValueError('Значение вне допустимого диапазона')
                draft['value']=value
                if draft['kind']=='deposit':await ask(update,context,'create_cap','Максимальный бонус в звёздах?',draft=draft)
                else:draft['cap']=value;await ask(update,context,'create_wager','Множитель отыгрыша от 0 до 1000?',draft=draft)
            elif step=='create_cap':
                value=int(raw)
                if not 1<=value<=1000000:raise ValueError('Сумма от 1 до 1000000')
                draft['cap']=value;await ask(update,context,'create_wager','Множитель отыгрыша от 0 до 1000?',draft=draft)
            elif step=='create_wager':
                value=int(raw)
                if not 0<=value<=1000:raise ValueError('Множитель от 0 до 1000')
                draft['wager']=value;await ask(update,context,'create_expires','Дата окончания: ДД.ММ.ГГГГ. Действует до конца дня по Екатеринбургу.',draft=draft)
            elif step=='create_expires':
                value=datetime.strptime(raw,'%d.%m.%Y').replace(tzinfo=TZ)+timedelta(days=1,seconds=-1)
                if value.timestamp()<=service.time.time():raise ValueError('Укажи будущую дату')
                draft['expires']=int(value.timestamp());await ask(update,context,'create_quota','Количество активаций от 1 до 1000000?',draft=draft)
            elif step=='create_quota':
                value=int(raw)
                if not 1<=value<=1000000:raise ValueError('Количество от 1 до 1000000')
                draft['quota']=value;clear(context);await confirmation(update,context,{'action':'create_promo',**draft},promo_text(draft)+f"\nАктиваций: {value}\nСоздать?")
        else:raise ValueError('Выбери действие кнопкой')
    except (ValueError,KeyError) as error:
        message=str(error)
        if message.startswith(('invalid literal','time data','not enough values','too many values')):message='Проверь формат и повтори ввод.'
        await show(update,esc(message))
    raise ApplicationHandlerStop

async def command(update,context):
    if not update.effective_chat or update.effective_chat.type!='private':return
    clear(context)
    name=update.effective_message.text.split()[0].split('@')[0]
    try:
        if name=='/admin':await admin_menu(update,context)
        elif name=='/history':await dispatch(update,context,'history')
        elif name in ('/paysupport','/support'):await dispatch(update,context,'tickets')
        elif name=='/withdraw':await dispatch(update,context,'withdraw')
        else:await home(update,context)
    except ValueError as error:await show(update,esc(error))
    raise ApplicationHandlerStop

async def legacy(update,context):
    if update.effective_chat.type!='private':return
    await update.callback_query.answer()
    mapping={'withdraw':'withdraw','profile':'home'}
    try:await dispatch(update,context,mapping.get(update.callback_query.data,'home'))
    except ValueError as error:await show(update,esc(error))
    raise ApplicationHandlerStop

def session_handler(handler):
    async def run(update,context):
        token=CURRENT_CONTEXT.set(context)
        try:return await handler(update,context)
        finally:CURRENT_CONTEXT.reset(token)
    return bot_sessions.persisted(run)

async def leave(update,context):
    clear(context)

async def unexpected(update,context):
    if context.user_data.get('account_flow'):
        await show(update,"На этом шаге отправь текст или нажми «Назад».")
        raise ApplicationHandlerStop

def install(app):
    app.add_handler(CommandHandler('start',session_handler(leave),filters=filters.ChatType.PRIVATE),group=-5)
    app.add_handler(CallbackQueryHandler(session_handler(leave),pattern='^(play|deposit|balance|bonuses|rules|replay:[0-9a-f]{24})$'),group=-5)
    app.add_handler(CommandHandler(['account','history','paysupport','support','withdraw','admin','cancel'],session_handler(command),filters=filters.ChatType.PRIVATE),group=-3)
    app.add_handler(CallbackQueryHandler(session_handler(callback),pattern='^(svc:|sv2:)'),group=-3)
    app.add_handler(CallbackQueryHandler(session_handler(legacy),pattern='^(withdraw|profile|admin_back|main_menu_from_nested)$'),group=-4)
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND,session_handler(text)),group=-3)

    app.add_handler(MessageHandler(filters.ALL & ~filters.TEXT & ~filters.COMMAND,session_handler(unexpected)),group=-3)
