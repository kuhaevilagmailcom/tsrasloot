"""Read models for paginated bot cards. No private state is exposed to other users."""
from datetime import datetime
import player_services as service

LABELS={'paid':'Оплачено','pending':'Ожидает','processing':'В обработке','rejected':'Отклонено','open':'Открыто','answered':'Ответ дан','closed':'Закрыто','credited':'Начислено','active':'Идёт','won':'Выигрыш','lost':'Проигрыш','enabled':'Активен','disabled':'Отключён'}
KINDS={'payments':'Пополнения','games':'Ставки','withdrawals':'Заявки','support':'Обращения','promos':'Промокоды','audit':'Журнал'}
def stamp(value):
    return datetime.fromtimestamp(value).strftime('%d.%m.%Y %H:%M') if value else 'Дата неизвестна'

def init():
    with service.closing(service.connection()) as db,db:
        columns={r[1] for r in db.execute('PRAGMA table_info(deposit_orders)')}
        if 'created_at' not in columns:
            db.execute('ALTER TABLE deposit_orders ADD COLUMN created_at INTEGER')

def resolve_user(db,value):
    if str(value).isdigit(): return int(value)
    row=db.execute('SELECT user_id FROM users WHERE lower(username)=lower(?)',(str(value).lstrip('@'),)).fetchone()
    if not row:raise ValueError('Пользователь не найден')
    return row[0]

def list_rows(kind,uid=None,filters=None,page=0):
    filters=filters or {}
    queries={
      'payments':"SELECT payload AS id,user_id,amount,CASE paid WHEN 1 THEN 'paid' ELSE 'pending' END AS status,created_at AS created FROM deposit_orders",
      'withdrawals':"SELECT id,user_id,amount,status,created_at AS created,method,details FROM wallet_withdrawal_requests",
      'support':"SELECT id,user_id,status,created,payment FROM support_tickets",
      'promos':"SELECT code AS id,NULL AS user_id,value AS amount,CASE enabled WHEN 1 THEN 'enabled' ELSE 'disabled' END AS status,NULL AS created FROM promo_codes",
      'audit':"SELECT id,actor AS user_id,action AS status,created,details FROM service_audit",
      'games':"""SELECT 'mini-'||id AS id,uid AS user_id,bet AS amount,
       CASE WHEN payout IS NULL THEN 'active' WHEN payout>bet THEN 'won' ELSE 'lost' END AS status,created,game,payout FROM practice_games
       UNION ALL SELECT 'bot-'||id,user_id,bet_amount,CASE WHEN win_amount>bet_amount THEN 'won' ELSE 'lost' END,CAST(strftime('%s',game_date) AS INTEGER),game_type,win_amount FROM games
       UNION ALL SELECT 'crash-'||id,uid,amount,CASE status WHEN 'active' THEN 'active' WHEN 'won' THEN 'won' ELSE 'lost' END,round_id*30,'crash',won FROM practice_crash_bets
       UNION ALL SELECT 'legacy-'||id,uid,bet,CASE WHEN payout IS NULL THEN 'active' WHEN payout>bet THEN 'won' ELSE 'lost' END,started,game,payout FROM arcade_rounds""",
    }
    if kind not in queries:raise ValueError('Раздел не найден')
    with service.closing(service.connection()) as db:
        target=uid or (resolve_user(db,filters['user']) if filters.get('user') else None)
        clauses=[];args=[]
        if target:clauses.append('user_id=?');args.append(target)
        if filters.get('status'):clauses.append('status=?');args.append(filters['status'])
        for key,operator in [('from','>='),('to','<=')]:
            if filters.get(key):clauses.append('created'+operator+'?');args.append(filters[key])
        sql='SELECT * FROM ('+queries[kind]+')'+(' WHERE '+' AND '.join(clauses) if clauses else '')
        return [dict(row) for row in db.execute(sql+' ORDER BY created DESC,id DESC LIMIT 7 OFFSET ?',(*args,max(0,page)*6))]

def detail(kind,key,uid=None):
    with service.closing(service.connection()) as db:
        if kind=='promos':
            row=db.execute('SELECT * FROM promo_codes WHERE code=?',(key,)).fetchone()
            if not row:raise ValueError('Промокод не найден')
            result=dict(row)
            result['activations']=db.execute('SELECT COUNT(*) FROM promo_activations WHERE code=?',(key,)).fetchone()[0]
            return result
        tables={'withdrawals':'wallet_withdrawal_requests','support':'support_tickets','payments':'deposit_orders','audit':'service_audit'}
        table=tables.get(kind)
        if not table:raise ValueError('Нет подробностей')
        column='payload' if kind=='payments' else 'id'
        row=db.execute('SELECT * FROM '+table+' WHERE '+column+'=?',(key,)).fetchone()
        if not row or (uid is not None and row['user_id']!=uid):raise ValueError('Запись не найдена')
        result=dict(row)
        if kind=='payments':
            charge=db.execute('SELECT charge_id FROM deposit_charges WHERE payload=?',(key,)).fetchone()
            result['charge_id']=charge[0] if charge else None
        if kind=='support':
            result['messages']=[dict(x) for x in db.execute('SELECT * FROM support_messages WHERE ticket_id=? ORDER BY id DESC LIMIT 12',(key,))]
            result['messages'].reverse()
            if row['payment']:
                result['payment_info']=dict(db.execute('SELECT * FROM deposit_orders WHERE payload=? AND user_id=?',(row['payment'],row['user_id'])).fetchone() or {})
        if kind=='withdrawals':
            result['events']=[dict(x) for x in db.execute('SELECT * FROM wallet_withdrawal_events WHERE request_id=? ORDER BY id',(key,))]
        return result

def user_card(value):
    with service.closing(service.connection()) as db:
        uid=resolve_user(db,value)
        row=db.execute('SELECT user_id,username FROM users WHERE user_id=?',(uid,)).fetchone()
        if not row:raise ValueError('Пользователь не найден')
        return dict(row)|service.profile(uid)

def add_message(uid,tid,text,admin=False):
    if not 1<=len(text.strip())<=2000:raise ValueError('Сообщение от 1 до 2000 символов')
    with service.closing(service.connection()) as db,db:
        db.execute('BEGIN IMMEDIATE')
        row=db.execute('SELECT * FROM support_tickets WHERE id=?',(tid,)).fetchone()
        if not row or (not admin and row['user_id']!=uid):raise ValueError('Обращение не найдено')
        db.execute('INSERT INTO support_messages(ticket_id,actor,body,created) VALUES(?,?,?,?)',(tid,uid,text,int(service.time.time())))
        status='answered' if admin else 'open'
        db.execute('UPDATE support_tickets SET status=? WHERE id=?',(status,tid))
        service.audit(db,uid,'support_message',{'ticket':tid})
        return row['user_id']
