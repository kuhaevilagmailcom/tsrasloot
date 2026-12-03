import json
import secrets
from telegram import InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import CommandHandler, CallbackQueryHandler, MessageHandler, ApplicationHandlerStop, filters
import account_api

def keyboard(rows):
    return InlineKeyboardMarkup([[InlineKeyboardButton(label,callback_data=data) for label,data in row] for row in rows])

async def home(update,context):
    uid=update.effective_user.id
    admin=await account_api.admin_allowed(uid)
    rows=[[('Профиль','svc:profile'),('История','svc:history')],[('Поддержка','svc:support'),('Вывод','svc:withdraw')]]
    if admin:rows.append([('Администрирование','svc:admin')])
    text='LOOT STARS · Личный кабинет'
    if update.callback_query:
        await update.callback_query.answer()
        await update.callback_query.edit_message_text(text,reply_markup=keyboard(rows))
    else:await update.effective_message.reply_text(text,reply_markup=keyboard(rows))

async def legacy_withdraw(update,context):
    await callback(update,context, override='withdraw')
    raise ApplicationHandlerStop

async def callback(update,context, override=None):
    if update.effective_chat.type!='private': return
    query=update.callback_query;await query.answer()
    action=override or query.data[4:];uid=update.effective_user.id
    back=[[('Назад','svc:home')]]
    if action=='home':
        context.user_data.pop('service_prompt',None)
        context.user_data.pop('promo_draft',None)
        context.user_data.pop('service_confirm',None)
        await home(update,context);return
    if action=='profile':
        data=await account_api.execute(uid,{'action':'profile'})
        await query.edit_message_text(f"Баланс {data['balance']} ★\nВ резерве {data['reserved']} ★\nОтыгрыш {data['remaining']} ★",reply_markup=keyboard([[('Промокод','svc:promo')]]+back));return
    if action=='admin':
        if not await account_api.admin_allowed(uid):return
        rows=[[(label,'svc:list:'+kind)] for kind,label in [('payments','Платежи'),('games','Ставки'),('withdrawals','Заявки'),('support','Обращения'),('promos','Промокоды'),('audit','Журнал')]]
        rows += [[('Создать промокод','svc:create_promo'),('Отключить код','svc:disable_promo')],[('Изменить заявку','svc:withdraw_status'),('Ответить','svc:reply')]]
        await query.edit_message_text('Администрирование',reply_markup=keyboard(rows+back));return
    if action=='history':
        await query.edit_message_text('История',reply_markup=keyboard([[(label,'svc:records:'+kind)] for kind,label in [('payments','Пополнения'),('games','Игры'),('withdrawals','Заявки'),('support','Обращения'),('promos','Бонусы')]]+back));return
    if action.startswith(('list:','records:')):
        mode,kind=action.split(':')
        context.user_data['service_prompt']={'action':'admin_list' if mode=='list' else 'records','kind':kind}
        await query.edit_message_text('Отправьте номер страницы (0 — первая). Для админского поиска можно JSON, например {"page":0,"user":"123","status":"pending"}.',reply_markup=keyboard(back));return
    prompts={
      'promo':('preview','Введите промокод.'),
      'support':('ticket','Опишите проблему с оплатой.'),
      'withdraw':('withdraw','Введите JSON заявки: {"amount":100,"method":"manual","details":"Способ получения"}. Сумма будет зарезервирована после отдельного подтверждения.'),
      'create_promo':('create_promo','Начните с названия кода. Далее бот запросит остальные параметры. Либо отправьте JSON: {"code":"BONUS","kind":"deposit","value":10,"cap":100,"wager":3,"expires":1893456000,"quota":100}. kind: fixed — звёзды, deposit — процент. expires — Unix-время окончания.'),
      'disable_promo':('disable_promo','Введите код для отключения.'),
      'withdraw_status':('withdraw_status','JSON: {"id":1,"status":"processing"}. Статусы processing, rejected, paid. paid ставьте только после выполнения выплаты.'),
      'reply':('reply','JSON ответа: {"id":1,"text":"Ответ игроку","status":"answered"}.'),
    }
    if action in prompts:
        name,text=prompts[action]
        if name in ('create_promo','disable_promo','withdraw_status','reply') and not await account_api.admin_allowed(uid):return
        context.user_data['service_prompt']={'action':name}
        await query.edit_message_text(text,reply_markup=keyboard(back));return
    if action=='confirm':
        body=context.user_data.pop('service_confirm',None)
        if body:
            try:result=await account_api.execute(uid,body);await query.edit_message_text('Готово: '+json.dumps(result,ensure_ascii=False)[:3500],reply_markup=keyboard(back))
            except ValueError as error:await query.edit_message_text(str(error),reply_markup=keyboard(back))
        return

async def text(update,context):
    prompt=context.user_data.get('service_prompt')
    if not prompt or update.effective_chat.type!='private':return
    uid=update.effective_user.id;raw=update.effective_message.text;body=dict(prompt)
    try:
        if prompt['action']=='create_promo' and not raw.lstrip().startswith('{'):
            fields=[('code','Название кода'),('kind','Тип: fixed или deposit'),('value','Награда или процент'),('cap','Максимальный бонус в звёздах'),('wager','Множитель отыгрыша'),('expires','Дата окончания в формате ГГГГ-ММ-ДД'),('quota','Количество активаций')]
            draft=context.user_data.setdefault('promo_draft',{})
            field,label=fields[len(draft)]
            if field=='expires':
                from datetime import datetime,timezone
                draft[field]=int(datetime.strptime(raw.strip(),'%Y-%m-%d').replace(tzinfo=timezone.utc).timestamp())
            else:
                draft[field]=raw.strip().upper() if field=='code' else raw.strip() if field=='kind' else int(raw)
            if len(draft)<len(fields):
                await update.effective_message.reply_text(fields[len(draft)][1])
                raise ApplicationHandlerStop
            body.update(draft)
            context.user_data.pop('promo_draft',None)
        elif prompt['action'] in ('preview','disable_promo'):body['code']=raw.strip()
        elif prompt['action']=='ticket':body['text']=raw
        else:
            parsed=json.loads(raw)
            if isinstance(parsed,int):parsed={'page':parsed}
            if not isinstance(parsed,dict):raise ValueError('Ожидается JSON')
            body.update(parsed);body['action']=prompt['action']
        if body['action']=='withdraw':
            body['key']=secrets.token_urlsafe(24)
            methods=await account_api.execute(uid,{'action':'methods'})
            if body.get('method') not in methods:raise ValueError('Неверный способ')
            context.user_data['service_confirm']=body
            await update.effective_message.reply_text(f"Сумма {body['amount']} ★\n{methods[body['method']]}\n{body['details']}",reply_markup=keyboard([[('Подтвердить','svc:confirm')]]))
        else:
            result=await account_api.execute(uid,body)
            if body['action']=='preview':
                context.user_data['service_confirm']={'action':'activate','code':body['code']}
                await update.effective_message.reply_text(json.dumps(result,ensure_ascii=False),reply_markup=keyboard([[('Активировать','svc:confirm')]]))
            else:
                await update.effective_message.reply_text(json.dumps(result,ensure_ascii=False,indent=2)[:3900],reply_markup=keyboard([[('Назад','svc:home')]]))
                if body['action']=='reply':await context.bot.send_message(chat_id=result['user_id'],text=result['message'])
                if body['action']=='withdraw_status':await context.bot.send_message(chat_id=result['user_id'],text=f"Заявка №{result['id']}: {result['status']}")
        context.user_data.pop('service_prompt',None)
    except (ValueError,KeyError,TypeError) as error:await update.effective_message.reply_text(str(error))
    raise ApplicationHandlerStop

def install(app):
    app.add_handler(CommandHandler(['account','history','paysupport'],home,filters=filters.ChatType.PRIVATE),group=-3)
    app.add_handler(CallbackQueryHandler(callback,pattern='^svc:'),group=-3)
    app.add_handler(CallbackQueryHandler(legacy_withdraw,pattern='^withdraw$'),group=-4)
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND,text),group=-3)
