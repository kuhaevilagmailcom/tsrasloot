"""Persistent administrator-controlled test grants in the shared wallet."""
import player_services as service

SCHEMA = """
CREATE TABLE IF NOT EXISTS test_coin_settings(
 id INTEGER PRIMARY KEY CHECK(id=1), amount INTEGER NOT NULL DEFAULT 10000,
 enabled INTEGER NOT NULL DEFAULT 0, campaign INTEGER NOT NULL DEFAULT 0);
INSERT OR IGNORE INTO test_coin_settings(id) VALUES(1);
CREATE TABLE IF NOT EXISTS test_coin_claims(
 campaign INTEGER NOT NULL,user_id INTEGER NOT NULL,amount INTEGER NOT NULL,
 PRIMARY KEY(campaign,user_id));
CREATE TABLE IF NOT EXISTS test_coin_actions(
 token TEXT PRIMARY KEY, actor INTEGER NOT NULL, kind TEXT NOT NULL, result INTEGER NOT NULL);
"""

def settings():
    with service.closing(service.connection()) as db:
        return dict(db.execute('SELECT * FROM test_coin_settings WHERE id=1').fetchone())

def execute(actor, body):
    """Caller must check administrator rights. Token makes confirmations idempotent."""
    kind=body['action'];token=body['key']
    with service.closing(service.connection()) as db,db:
        db.execute('BEGIN IMMEDIATE')
        previous=db.execute('SELECT actor,kind,result FROM test_coin_actions WHERE token=?',(token,)).fetchone()
        if previous:
            if previous['actor']!=actor or previous['kind']!=kind:raise ValueError('Подтверждение недействительно')
            return previous['result']
        config=dict(db.execute('SELECT * FROM test_coin_settings WHERE id=1').fetchone())
        # Reject a confirmation whose amount or campaign has since changed.
        if any(body.get(k)!=config[k] for k in ('amount','campaign','enabled')):
            raise ValueError('Настройки изменились. Открой раздел заново.')
        count=0
        if kind=='test_amount':
            amount=body.get('value')
            if type(amount) is not int or not 1<=amount<=1000000:raise ValueError('Сумма от 1 до 1 000 000')
            db.execute('UPDATE test_coin_settings SET amount=?,enabled=0 WHERE id=1',(amount,))
        elif kind=='test_toggle':
            db.execute('UPDATE test_coin_settings SET enabled=?,campaign=campaign+? WHERE id=1',
                       (0 if config['enabled'] else 1,0 if config['enabled'] else 1))
        elif kind=='test_all':
            # One SQL transaction: either every wallet is credited or none is.
            count=db.execute('UPDATE users SET balance=balance+?',(config['amount'],)).rowcount
        else:raise ValueError('Неизвестное действие')
        db.execute('INSERT INTO test_coin_actions VALUES(?,?,?,?)',(token,actor,kind,count))
        service.audit(db,actor,kind,{**body,'users':count})
        return count

def claim(uid):
    with service.closing(service.connection()) as db,db:
        db.execute('BEGIN IMMEDIATE')
        config=db.execute('SELECT * FROM test_coin_settings WHERE id=1').fetchone()
        if not config['enabled']:return 0
        if not db.execute('SELECT 1 FROM users WHERE user_id=?',(uid,)).fetchone():return 0
        changed=db.execute('INSERT OR IGNORE INTO test_coin_claims VALUES(?,?,?)',
                           (config['campaign'],uid,config['amount'])).rowcount
        if not changed:return 0
        db.execute('UPDATE users SET balance=balance+? WHERE user_id=?',(config['amount'],uid))
        service.audit(db,uid,'test_coins_received',{'campaign':config['campaign'],'amount':config['amount']})
        return config['amount']
