"""Game and wallet API for the Mini App."""
import asyncio
from contextlib import contextmanager, closing
import json
import math
import os
import secrets
import sqlite3
import time
from telegram import LabeledPrice
import database
import aiosqlite
from pathlib import Path
from aiohttp import web

GAMES = ("mines", "tower", "balloon", "fishing", "puck", "crash")
PUBLIC = {"/api/crash/state", "/api/stats/recent-wins"}
DEPOSIT_RULES = {"currencies": {"stars": {"min": 1, "max": 10000, "presets": [10, 50, 100, 500]}}}
RNG = secrets.SystemRandom()
CURRENCY = {"stars": {"symbol": "★", "title": "Звёзды", "min_bet": 1,
                      "max_bet": 1000, "presets": [10, 50, 100, 500], "default_bet": 10}}
TOWER_MULT = [round(1.5 ** (i+1), 2) for i in range(10)]
FISH_DEPTHS = []
for i, (name, multiplier) in enumerate([("Мелководье", 2), ("Глубина", 4), ("Омут", 8)]):
    FISH_DEPTHS.append({"id": str(i+1), "name": name, "catches": [
        {"id":"boot","name":"Сапог","multiplier":0,"chance":100-100/multiplier,"class":0},
        {"id":"fish","name":"Рыба","multiplier":multiplier,"chance":100/multiplier,"class":min(i+1,4)}
    ]})
PUCK_LEVELS = [{"id":str(m),"multiplier":m,"zone_radius":r,"chance":round(100*math.pi*r*r,2)}
               for m,r in [(2,.30),(3,.24),(5,.18),(8,.14),(10,.11)]]
CONFIG = {
    "mines": {"grid_size":5,"mines_options":list(range(3,25)),"default_mines":3},
    "tower": {"rows":10,"cols":3,"multipliers":TOWER_MULT},
    "balloon": {},
    "fishing": {"default_depth":"1","depths":FISH_DEPTHS},
    "puck": {"default_difficulty":"2","difficulties":PUCK_LEVELS,
             "puck_radius":.035,"start":{"x":.5,"y":.83},"throw_distance":1.8}
}

def owns(path):
    return path in PUBLIC or path in ("/api/auth/verify","/api/deposit","/api/deposit/invoice",
        "/api/contest","/api/admin/gifts","/api/admin/gift-delivery","/api/wallet","/api/wallet/invoice") or any(
        path.startswith("/api/"+g+"/") for g in GAMES)

class Refusal(ValueError):
    pass

def require(cond, msg="Некорректный запрос"):
    if not cond:
        raise Refusal(msg)

def integer(value, low, high):
    require(type(value) is int and low <= value <= high)
    return value

def numeric(value, low, high):
    require(type(value) in (int,float) and math.isfinite(value) and low <= value <= high)
    return float(value)

def factor(bet, multiplier):
    return min(1000000000, math.floor(bet*multiplier+1e-8))

def read_json(row):
    return json.loads(row["state"])

WELCOME_BALANCE = 10000

def ensure_closed_balance(db, uid):
    db.execute("INSERT OR IGNORE INTO users(user_id,balance) VALUES(?,0)",(uid,))
    if db.execute("INSERT OR IGNORE INTO closed_welcome_grants(user_id) VALUES(?)",(uid,)).rowcount:
        db.execute("UPDATE users SET balance=MAX(COALESCE(balance,0),?) WHERE user_id=?",(WELCOME_BALANCE,uid))
    return db.execute("SELECT balance FROM users WHERE user_id=?",(uid,)).fetchone()[0]

class WalletConnection(sqlite3.Connection):
    shared_wallet = False
    live_wallet = False


def balance(db, uid):
    if getattr(db,"live_wallet",False):
        db.execute("INSERT OR IGNORE INTO users(user_id,balance) VALUES(?,0)", (uid,))
        return db.execute("SELECT balance FROM users WHERE user_id=?", (uid,)).fetchone()[0]
    if getattr(db,"shared_wallet",False):
        return ensure_closed_balance(db,uid)
    db.execute("INSERT OR IGNORE INTO practice_wallet(uid,balance) VALUES(?,1000)",(uid,))
    return db.execute("SELECT balance FROM practice_wallet WHERE uid=?",(uid,)).fetchone()[0]

def debit(db, uid, amount):
    balance(db,uid)
    if db.shared_wallet or db.live_wallet:
        require(db.execute("UPDATE users SET balance=balance-? WHERE user_id=? AND balance>=?",(amount,uid,amount)).rowcount==1,"Недостаточно средств")
        return
    require(db.execute("UPDATE practice_wallet SET balance=balance-? WHERE uid=? AND balance>=?",
                       (amount,uid,amount)).rowcount==1, "Недостаточно тренировочных очков")

def credit(db,uid,amount):
    if db.shared_wallet or db.live_wallet:
        require(db.execute("UPDATE users SET balance=balance+? WHERE user_id=?",(amount,uid)).rowcount==1)
        return
    db.execute("UPDATE practice_wallet SET balance=balance+? WHERE uid=?",(amount,uid))

def mine_mult(n,k):
    return round(math.comb(25,k)/math.comb(25-n,k),2)

def balloon_mult(k):
    return round(1.26**k,2)

def money_fields(db,uid):
    b=balance(db,uid)
    return {"new_balance":b,"balances":{"stars":b},"currency":"stars"}

def game_view(row):
    s=read_json(row)
    result={"game_id":row["id"],"bet":row["bet"],"currency":"stars",
            "current_multiplier":s.get("mult",1),"potential_payout":factor(row["bet"],s["mult"]) if s.get("steps",0) else 0,
            "revealed":s.get("revealed",[])}
    g=row["game"]; k=s.get("steps",0)
    if g=="mines":
        n=s["n"]; prev=[{"multiplier":mine_mult(n,i),"payout":factor(row["bet"],mine_mult(n,i))} for i in range(1,26-n)]
        result.update(mines_count=n,multipliers_preview=prev,next_multiplier=prev[k]["multiplier"] if k<len(prev) else None,
                      next_payout=prev[k]["payout"] if k<len(prev) else None)
    if g=="tower":
        result.update(current_row=k,multipliers_preview=TOWER_MULT)
    if g=="balloon":
        result.update(pumps=k,next_multiplier=balloon_mult(k+1),pop_chance=round(100*(1-1/1.26),2))
    if g=="fishing":
        result.update(depth=s["depth"],stage=s.get("stage","waiting"),bite_in_ms=max(100,int((s["bite_at"]-time.time())*1000)))
        if s.get("stage")=="fight": result["class"]=s["fish"]["class"]
    if g=="puck":
        result.update(difficulty=s["difficulty"],zone=s["zone"],multiplier=s["target"],win_payout=factor(row["bet"],s["target"]))
    return result

class Engine:
    def __init__(self,path,authenticate,bot=None,admins=(),live_gifts=False,clock=time.time, *, practice=False, shared_wallet=False, live_wallet=False):
        self.path=Path(path);self.path.parent.mkdir(parents=True,exist_ok=True)
        self.authenticate=authenticate;self.bot=bot;self.admins=set(admins);self.live_gifts=live_gifts
        self.clock=clock;self.lock=asyncio.Lock();self.practice=practice
        self.shared_wallet=shared_wallet
        self.live_wallet=live_wallet
        if live_wallet and (practice or shared_wallet or self.path.resolve() != Path(database.DB_NAME).resolve()):
            raise ValueError("The live engine must use the bot database and an independent mode")
        if live_wallet:
            with closing(sqlite3.connect(self.path)) as db:
                marker = db.execute("SELECT 1 FROM sqlite_master WHERE name='loot_closed_environment'").fetchone()
                if marker:
                    raise ValueError("The practice ledger cannot accept real Stars")
        if shared_wallet:
            if not practice or live_gifts or not self.admins:
                raise ValueError("Shared wallet is only for the closed, non-redeemable environment")
            with closing(sqlite3.connect(self.path)) as db:
                if db.execute("SELECT mode FROM loot_closed_environment").fetchone()!=("nonredeemable-v1",):
                    raise ValueError("Closed environment marker required")
        with self.db() as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS practice_wallet(uid INTEGER PRIMARY KEY,balance INTEGER NOT NULL CHECK(balance>=0));
            CREATE TABLE IF NOT EXISTS practice_games(id TEXT PRIMARY KEY,uid INTEGER NOT NULL,game TEXT NOT NULL,bet INTEGER NOT NULL,state TEXT NOT NULL,payout INTEGER,created INTEGER NOT NULL);
            CREATE UNIQUE INDEX IF NOT EXISTS practice_active ON practice_games(uid,game) WHERE payout IS NULL;
            CREATE TABLE IF NOT EXISTS practice_actions(uid INTEGER NOT NULL,game_id TEXT NOT NULL,action TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(uid,game_id,action));
            CREATE TABLE IF NOT EXISTS practice_crash_round(id INTEGER PRIMARY KEY,point REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS practice_crash_bets(id TEXT PRIMARY KEY,uid INTEGER NOT NULL,round_id INTEGER NOT NULL,request_id TEXT NOT NULL,amount INTEGER NOT NULL,auto REAL,status TEXT NOT NULL DEFAULT 'active',won INTEGER,mult REAL,UNIQUE(uid,request_id));
            CREATE TABLE IF NOT EXISTS practice_wins(id INTEGER PRIMARY KEY,game TEXT NOT NULL,bet INTEGER NOT NULL,payout INTEGER NOT NULL,created INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS gift_delivery(id TEXT PRIMARY KEY,actor INTEGER NOT NULL,recipient INTEGER NOT NULL,gift TEXT NOT NULL,mode TEXT NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL);
            """)
    @contextmanager
    def db(self):
        db=sqlite3.connect(self.path,timeout=10,factory=WalletConnection)
        db.shared_wallet=self.shared_wallet
        db.live_wallet=self.live_wallet
        db.row_factory=sqlite3.Row
        try:
            with db:
                if self.shared_wallet or self.live_wallet: db.execute("BEGIN IMMEDIATE")
                yield db
        finally:
            db.close()

    def get_user(self,request,body=None):
        data=(body or {}).get("initData") if request.path=="/api/auth/verify" else None
        if data is None:
            prefix="TelegramWebApp "
            header=request.headers.get("Authorization","")
            data=header[len(prefix):] if header.startswith(prefix) else ""
        require(isinstance(data,str) and len(data)<=12000,"Не удалось проверить Telegram")
        user=self.authenticate(data)
        if not user: raise web.HTTPUnauthorized(text="Telegram authorization required")
        return user

    def finish(self,db,row,s,payout,extra):
        db.execute("UPDATE practice_games SET state=?,payout=? WHERE id=?",(json.dumps(s),payout,row["id"]))
        if self.live_wallet:
            import player_services
            player_services.wager(db,row["uid"],row["bet"],"advance:"+row["id"])
        if payout: credit(db,row["uid"],payout)
        if payout>row["bet"]: db.execute("INSERT INTO practice_wins(game,bet,payout,created) VALUES(?,?,?,?)",(row["game"],row["bet"],payout,int(self.clock())))
        return {"success":True,"game_over":True,"payout":payout,**extra,**money_fields(db,row["uid"])}

    def game(self,db,uid,g,action,b):
        if action=="active":
            row=db.execute("SELECT * FROM practice_games WHERE uid=? AND game=? AND payout IS NULL",(uid,g)).fetchone()
            return {"success":True,"game":game_view(row) if row else None,"config":CONFIG[g],**money_fields(db,uid)}
        if action=="start":
            require(b.get("currency","stars")=="stars")
            bet=integer(b.get("bet_amount"),1,1000)
            require(not db.execute("SELECT 1 FROM practice_games WHERE uid=? AND game=? AND payout IS NULL",(uid,g)).fetchone(),"Завершите активную игру")
            s={"steps":0,"mult":1,"revealed":[]}
            if g=="mines":
                n=integer(b.get("mines_count"),3,24);s.update(n=n,traps=RNG.sample(range(25),n))
            elif g=="tower":
                s["traps"]=[RNG.randrange(3) for _ in range(10)]
            elif g=="balloon":
                s["limit"]=next((i for i in range(1,11) if RNG.random()<1-1/1.26),11)
            elif g=="fishing":
                depth=next((x for x in FISH_DEPTHS if x["id"]==b.get("depth")),None);require(depth)
                fish=RNG.choices(depth["catches"],weights=[x["chance"] for x in depth["catches"]])[0]
                s.update(depth=depth["id"],fish=fish,bite_at=self.clock()+3,stage="waiting")
            elif g=="puck":
                level=next((x for x in PUCK_LEVELS if x["id"]==b.get("difficulty")),None);require(level)
                s.update(difficulty=level["id"],target=level["multiplier"],zone={"cx":RNG.uniform(.3,.7),"cy":RNG.uniform(.25,.55),"r":level["zone_radius"]})
            debit(db,uid,bet)
            gid=secrets.token_hex(16)
            db.execute("INSERT INTO practice_games VALUES(?,?,?,?,?,NULL,?)",(gid,uid,g,bet,json.dumps(s),int(self.clock())))
            row=db.execute("SELECT * FROM practice_games WHERE id=?",(gid,)).fetchone()
            return {"success":True,**game_view(row),**money_fields(db,uid)}
        gid=b.get("game_id");require(isinstance(gid,str) and len(gid)==32)
        row=db.execute("SELECT * FROM practice_games WHERE uid=? AND game=? AND id=?",(uid,g,gid)).fetchone()
        require(row,"Игра не найдена")
        s=read_json(row); k=s["steps"]; bet=row["bet"]
        # Repeated terminal/reveal requests return their previously stored result.
        key=action+":"+str(b.get("row"))+":"+str(b.get("col")) if action=="reveal" else action
        # Pump requests have no action ID in the source client; one HTTP request means one move.
        if action=="pump": key="pump:"+str(k)
        old=db.execute("SELECT result FROM practice_actions WHERE uid=? AND game_id=? AND action=?",(uid,gid,key)).fetchone()
        if old: return {**json.loads(old[0]),**money_fields(db,uid)}
        require(row["payout"] is None,"Игра завершена")
        grid=None;result=None
        if g=="mines":
            grid=[[int(r*5+c in s["traps"]) for c in range(5)] for r in range(5)]
        if g=="tower":
            grid=[[int(c==s["traps"][r]) for c in range(3)] for r in range(10)]
        if action=="cashout" and g in ("mines","tower","balloon"):
            require(k>0,"Сначала сделайте ход")
            result=self.finish(db,row,s,factor(bet,s["mult"]),{"grid":grid,"multiplier":s["mult"]})
        elif action=="reveal" and g in ("mines","tower"):
            r=integer(b.get("row"),0,4 if g=="mines" else 9)
            c=integer(b.get("col"),0,4 if g=="mines" else 2)
            require([r,c] not in s["revealed"] and (g!="tower" or r==k),"Выберите доступную клетку")
            hit=bool(grid[r][c]);s["revealed"].append([r,c]);s["steps"]+=1
            flag="is_mine" if g=="mines" else "is_trap"
            if hit: result=self.finish(db,row,s,0,{flag:True,"grid":grid})
            else:
                s["mult"]=mine_mult(s["n"],k+1) if g=="mines" else TOWER_MULT[k]
                if k+1==(25-s["n"] if g=="mines" else 10):
                    result=self.finish(db,row,s,factor(bet,s["mult"]),{flag:False,"grid":grid,"auto_cashout":True,
                        "current_multiplier":s["mult"],"potential_payout":factor(bet,s["mult"]),"current_row":k+1})
        elif g=="balloon" and action=="pump":
            s["steps"]+=1
            if s["steps"]>=s["limit"]:
                result=self.finish(db,row,s,0,{"popped":True,"pumps":s["steps"],"pop_at_multiplier":balloon_mult(s["steps"])})
            else:
                s["mult"]=balloon_mult(s["steps"])
                if s["steps"]==10:
                    result=self.finish(db,row,s,factor(bet,s["mult"]),{"auto_cashout":True,"pumps":s["steps"],
                        "current_multiplier":s["mult"],"potential_payout":factor(bet,s["mult"])})
        elif g=="fishing" and action=="hook":
            require(s["stage"]=="waiting" and self.clock()>=s["bite_at"]-.5,"Пока рано подсекать")
            s["stage"]="fight";s["hook_at"]=self.clock()
        elif g=="fishing" and action=="finish":
            require(s["stage"]=="fight" and b.get("outcome") in ("landed","lost"),"Сначала подсекайте")
            fish=s["fish"]
            outcome=("landed" if fish["multiplier"] else "lost") if self.live_wallet else b["outcome"]
            result=self.finish(db,row,s,factor(bet,fish["multiplier"]) if outcome=="landed" else 0,
                               {"outcome":outcome,"catch":fish,"bet":bet})
        elif g=="puck" and action=="throw":
            angle=numeric(b.get("angle"),-math.pi,math.pi);power=numeric(b.get("power"),0,1)
            def fold(x):
                x=(x-.035)%1.86
                return .035+(x if x<=.93 else 1.86-x)
            x=fold(.5+math.cos(angle)*power*1.8);y=fold(.83+math.sin(angle)*power*1.8)
            zone=s["zone"];won=math.hypot(x-zone["cx"],y-zone["cy"])<=zone["r"]
            aim = {"x": x, "y": y}
            if self.live_wallet:
                chance = .96 / s["target"] * (1 if won else .75)
                won = RNG.random() < chance
                if won:
                    x = zone["cx"] + RNG.uniform(-.45, .45) * zone["r"]
                    y = zone["cy"] + RNG.uniform(-.45, .45) * zone["r"]
                else:
                    x = .05 if zone["cx"] > .5 else .95
            result=self.finish(db,row,s,factor(bet,s["target"]) if won else 0,{"result":"win" if won else "lose",
                        "multiplier":s["target"],"aim":aim,"rest":{"x":x,"y":y}})
        else: raise Refusal("Неизвестный ход")
        if result is None:
            db.execute("UPDATE practice_games SET state=? WHERE id=?",(json.dumps(s),gid))
            row=db.execute("SELECT * FROM practice_games WHERE id=?",(gid,)).fetchone()
            result={"success":True,**game_view(row),**money_fields(db,uid)}
        db.execute("INSERT OR IGNORE INTO practice_actions VALUES(?,?,?,?)",(uid,gid,key,json.dumps(result)))
        return result

    def crash_state(self,db):
        now=self.clock();rid=int(now//30);start=rid*30
        point = max(1, min(8, math.floor(96 / max(RNG.random(), 1e-10)) / 100)) if self.live_wallet else round(RNG.uniform(1.15,5.6),2)
        db.execute("INSERT OR IGNORE INTO practice_crash_round VALUES(?,?)",(rid,point))
        point=db.execute("SELECT point FROM practice_crash_round WHERE id=?",(rid,)).fetchone()[0]
        elapsed=now-start-15;end=math.log(point)/.15
        phase="betting" if elapsed<0 else "playing" if elapsed<end else "crashed"
        mult=1 if elapsed<0 else min(point,math.floor(math.exp(min(elapsed,end)*.15)*100)/100)
        rows=db.execute("SELECT b.*,r.point FROM practice_crash_bets b JOIN practice_crash_round r ON r.id=b.round_id WHERE b.status='active' AND b.round_id<=?",(rid,)).fetchall()
        for row in rows:
            x=now-row["round_id"]*30-15;target=row["auto"];cp=row["point"]
            if target and target<cp and x>=math.log(target)/.15:
                self.settle_crash(db,row,target)
            elif x>=math.log(cp)/.15: self.settle_crash(db,row,0)
        bets=[self.bet_view(x) for x in db.execute("SELECT * FROM practice_crash_bets WHERE round_id=?",(rid,))]
        history=[{"round_number":x["id"],"crash_point":x["point"]} for x in db.execute("SELECT * FROM practice_crash_round WHERE id<? ORDER BY id DESC LIMIT 20",(rid,))]
        return {"round_id":rid,"round_number":rid,"phase":phase,"multiplier":mult,"history":history[::-1],
                "players_count":db.execute("SELECT COUNT(DISTINCT uid) FROM practice_crash_bets WHERE round_id=?",(rid,)).fetchone()[0],
                "total_bets":{"stars":sum(x["amount"] for x in bets)},"bets":bets,
                **({"crash_point":point} if phase=="crashed" else {})}

    def bet_view(self,row):
        return {"bet_id":row["id"],"amount":row["amount"],"currency":"stars","auto_cashout_at":row["auto"],
                "status":row["status"],"won_amount":row["won"],"cashout_multiplier":row["mult"]}

    def settle_crash(self,db,row,mult):
        amount=factor(row["amount"],mult)
        if db.execute("UPDATE practice_crash_bets SET status=?,won=?,mult=? WHERE id=? AND status='active'",
            ("won" if mult else "lost",amount,mult,row["id"])).rowcount:
            if self.live_wallet:
                import player_services
                player_services.wager(db,row["uid"],row["amount"],"crash:"+row["id"])
            if amount: credit(db,row["uid"],amount)
            if amount>row["amount"]: db.execute("INSERT INTO practice_wins(game,bet,payout,created) VALUES('crash',?,?,?)",
                                              (row["amount"],amount,int(self.clock())))

    def crash(self,db,uid,action,b):
        st=self.crash_state(db)
        if action=="state": return st
        if action=="my-bets":
            return {"round_id":st["round_id"],"bets":[self.bet_view(x) for x in db.execute("SELECT * FROM practice_crash_bets WHERE uid=? AND round_id=?",(uid,st["round_id"]))],**money_fields(db,uid)}
        if action=="bet":
            rid=b.get("request_id");require(isinstance(rid,str) and 1<=len(rid)<=128)
            old=db.execute("SELECT * FROM practice_crash_bets WHERE uid=? AND request_id=?",(uid,rid)).fetchone()
            if old: return {"success":True,**self.bet_view(old),"round_id":old["round_id"],**money_fields(db,uid)}
            require(st["phase"]=="betting" and self.clock()%30<14.8,"Приём ставок завершён")
            require(b.get("currency","stars")=="stars")
            bet=integer(b.get("amount"),1,1000)
            require(db.execute("SELECT COUNT(*) FROM practice_crash_bets WHERE uid=? AND round_id=?",(uid,st["round_id"])).fetchone()[0]<2,"Не больше двух ставок")
            auto=b.get("auto_cashout_at")
            if auto is not None: auto=numeric(auto,1.01,1000)
            debit(db,uid,bet);bid=secrets.token_hex(16)
            db.execute("INSERT INTO practice_crash_bets(id,uid,round_id,request_id,amount,auto) VALUES(?,?,?,?,?,?)",(bid,uid,st["round_id"],rid,bet,auto))
            return {"success":True,"bet_id":bid,"round_id":st["round_id"],**money_fields(db,uid)}
        if action=="cashout":
            bid=b.get("bet_id");require(isinstance(bid,str))
            row=db.execute("SELECT * FROM practice_crash_bets WHERE id=? AND uid=?",(bid,uid)).fetchone()
            require(row,"Ставка не найдена")
            if row["status"]=="won": return {"success":True,"won_amount":row["won"],"multiplier":row["mult"],**money_fields(db,uid)}
            require(row["status"]=="active" and st["phase"]=="playing" and row["round_id"]==st["round_id"],"Ставка уже завершена")
            self.settle_crash(db,row,st["multiplier"])
            return {"success":True,"won_amount":factor(row["amount"],st["multiplier"]),"multiplier":st["multiplier"],**money_fields(db,uid)}
        raise Refusal("Неизвестное действие")

    async def gift(self,uid,b):
        require(not self.shared_wallet,"В закрытом режиме выдача отключена")
        require(uid in self.admins,"Доступ запрещён")
        recipient=integer(b.get("user_id"),1,2**52)
        gid=b.get("gift_id");key=b.get("request_id")
        require(isinstance(gid,str) and gid.isdecimal() and len(gid)<=30 and isinstance(key,str) and 8<=len(key)<=128)
        live=b.get("live") is True
        require(not live or (self.live_gifts and b.get("confirm")=="SEND"),"Реальная отправка отключена или не подтверждена")
        mode="live" if live else "dry_run"
        async with self.lock:
            with self.db() as db:
                old=db.execute("SELECT * FROM gift_delivery WHERE id=?",(key,)).fetchone()
                if old:
                    require(old["actor"]==uid and old["recipient"]==recipient and old["gift"]==gid and old["mode"]==mode,"Конфликт идентификатора")
                    return {"success":old["status"] in ("sent","simulated"),"status":old["status"],"mode":mode,"request_id":key}
                db.execute("INSERT INTO gift_delivery VALUES(?,?,?,?,?,?,?)",(key,uid,recipient,gid,mode,"pending",int(self.clock())))
        # A failed/ambiguous live call is never automatically retried.
        status="simulated" if not live else "unknown"
        if live:
            try:
                gifts=await self.bot.get_available_gifts()
                if not any(str(g.id)==gid for g in gifts.gifts): status="unavailable"
                else:
                    status="sent" if await self.bot.send_gift(user_id=recipient,gift_id=gid) else "unknown"
            except Exception:
                status="unknown"
        async with self.lock:
            with self.db() as db:
                db.execute("UPDATE gift_delivery SET status=? WHERE id=?",(status,key))
        return {"success":status in ("sent","simulated"),"status":status,"mode":mode,"request_id":key}

    async def wallet(self,uid,user,b,invoice=False):
        if self.shared_wallet:
            require(not invoice,"Оплата отключена")
            with self.db() as db:
                return {"success":True,"balance":balance(db,uid),"deposit_enabled":False,"currency":"points","games_use_balance":True}
        enabled=os.getenv("ADVANCE_ENABLE_REAL_DEPOSITS","1" if self.live_wallet else "0")=="1"
        if invoice:
            require(enabled,"Реальные пополнения пока отключены")
            if not self.live_wallet:
                require(b.get("confirm")=="LEGACY_WALLET","Подтвердите пополнение отдельного баланса")
            amount=integer(b.get("amount"),1,10000)
            await database.add_user_if_not_exists(uid,user.get("username"))
            payload="deposit-"+secrets.token_urlsafe(24)
            await database.create_deposit_order(payload,uid,amount)
            try:
                link=await self.bot.create_invoice_link(
                    title="LOOT STARS — пополнение счёта",
                    description="Пополнение общего игрового баланса LOOT STARS" if self.live_wallet else
                        "Пополнение существующего баланса бота. Тренировочные игры не используют этот баланс.",
                    payload=payload,currency="XTR",prices=[LabeledPrice("Звёзды",amount)],provider_token="")
            except Exception:
                raise web.HTTPServiceUnavailable(text="Telegram invoice unavailable")
            return {"success":True,"link":link}
        return {"success":True,"balance":await database.get_user_balance(uid),
                "deposit_enabled":enabled,"currency":"XTR","games_use_balance":self.live_wallet}

    async def actual_snapshot(self, uid, after=None):
        async with aiosqlite.connect(database.DB_NAME) as db:
            await db.execute("BEGIN")
            row=await (await db.execute("SELECT balance FROM users WHERE user_id=?",(uid,))).fetchone()
            amount=row[0] if row else 0
            row=await (await db.execute("SELECT COALESCE(MAX(id),0) FROM deposits WHERE user_id=?",(uid,))).fetchone()
            last=row[0]
            deposits=[]
            if after is not None:
                rows=await (await db.execute("SELECT id,amount FROM deposits WHERE user_id=? AND id>? ORDER BY id LIMIT 100",(uid,after))).fetchall()
                deposits=[{"id":r[0],"amount":r[1],"currency":"stars"} for r in rows]
                if deposits: last=deposits[-1]["id"]
            return {"success":True,"balances":{"stars":amount},"new_balance":amount,"currency":"stars","last_id":last,"deposits":deposits}

    def readonly_crash(self):
        rid=int(self.clock()//30)
        return {"round_id":rid,"round_number":rid,"phase":"betting","multiplier":1,
                "history":[],"players_count":0,"total_bets":{"stars":0},"bets":[]}

    async def production_api(self, p, uid, user, b, request):
        if p=="/api/auth/verify":
            snap=await self.actual_snapshot(uid)
            # Do not advertise funding an unavailable game.
            return {"success":True,"user":{"id":uid,"balances":snap["balances"]},
                    "currencies":CURRENCY,"closed_games":[],"deposit":None,"games_available":False}
        if p=="/api/deposit":
            after=request.query.get("after")
            if after is not None:
                require(after.isdecimal() and len(after)<=18)
                after=int(after)
            return await self.actual_snapshot(uid,after)
        if p=="/api/deposit/invoice":
            raise Refusal("Пополнение в новом Mini App временно недоступно")
        if p=="/api/contest":
            return {"status":"none","me":{},"top":[],"server_time":int(self.clock())}
        if p=="/api/stats/recent-wins":
            return {"success":True,"wins":[]}
        if p=="/api/crash/state": return self.readonly_crash()
        if p=="/api/crash/my-bets":
            return {"round_id":self.readonly_crash()["round_id"],"bets":[],**(await self.actual_snapshot(uid))}
        _,_,game,action=p.split("/")
        if action=="active" and game in CONFIG:
            return {"success":True,"game":None,"config":CONFIG[game],**(await self.actual_snapshot(uid))}
        raise Refusal("Ставки временно недоступны: проверяется серверная логика. Баланс не изменён.")

    async def api(self,request):
        try:
            b=await request.json() if request.method=="POST" else {}
            require(isinstance(b,dict))
            p=request.path
            user=None if p in PUBLIC else self.get_user(request,b)
            uid=user["id"] if user else None
            if p in ("/api/wallet","/api/wallet/invoice"):
                return web.json_response(await self.wallet(uid,user,b,p.endswith("/invoice")))
            if p=="/api/admin/gift-delivery": return web.json_response(await self.gift(uid,b))
            if p=="/api/admin/gifts":
                require(not self.shared_wallet,"Выдача отключена")
                require(uid in self.admins,"Доступ запрещён")
                if not self.live_gifts or request.query.get("live")!="1": return web.json_response({"mode":"dry_run","gifts":[{"id":"1","star_count":0}]})
                gifts=await self.bot.get_available_gifts()
                return web.json_response({"mode":"live","gifts":[{"id":str(g.id),"star_count":g.star_count} for g in gifts.gifts]})
            if self.live_wallet and p=="/api/deposit/invoice":
                return web.json_response(await self.wallet(uid,user,b,invoice=True))
            if self.live_wallet and p=="/api/deposit":
                return web.json_response(await self.production_api(p,uid,user,b,request))
            if not (self.practice or self.live_wallet):
                return web.json_response(await self.production_api(p,uid,user,b,request))
            async with self.lock:
                with self.db() as db:
                    if p=="/api/auth/verify":
                        deposit = DEPOSIT_RULES if self.live_wallet and os.getenv("ADVANCE_ENABLE_REAL_DEPOSITS","1")=="1" else None
                        out={"success":True,"user":{"id":uid,"balances":{"stars":balance(db,uid)}},"currencies":({ "stars":{**CURRENCY["stars"],"title":"Очки без денежной стоимости"}} if self.shared_wallet else CURRENCY),"closed_games":[],"deposit":deposit,"games_available":True,"closed_environment":self.shared_wallet}
                    elif p=="/api/deposit": out={"success":True,"last_id":0,"deposits":[],**money_fields(db,uid)}
                    elif p=="/api/deposit/invoice": raise Refusal("Тренировочный режим: реальные платежи отключены")
                    elif p=="/api/contest": out={"status":"none","me":{},"top":[],"server_time":int(self.clock())}
                    elif p=="/api/stats/recent-wins":
                        out={"success":True,"wins":[{"game":x["game"],"bet":x["bet"],"payout":x["payout"],
                             "currency":"stars","player":"Игрок","timestamp":x["created"]} for x in db.execute("SELECT * FROM practice_wins ORDER BY id DESC LIMIT 5")]}
                    else:
                        _,_,g,a=p.split("/")
                        out=self.crash(db,uid,a,b) if g=="crash" else self.game(db,uid,g,a,b)
            return web.json_response(out)
        except (Refusal,ValueError,TypeError,KeyError) as e:
            return web.json_response({"success":False,"detail":str(e) if isinstance(e,Refusal) else "Некорректный запрос"},status=400)

    async def websocket(self,request):
        ws=web.WebSocketResponse(heartbeat=20,max_msg_size=1024)
        await ws.prepare(request)
        last=None; last_bets=None
        try:
            while not ws.closed:
                async with self.lock:
                    if self.practice or self.live_wallet:
                        with self.db() as db: st=self.crash_state(db)
                    else: st=self.readonly_crash()
                phase=(st["round_id"],st["phase"])
                if last is None:
                    await ws.send_json({"type":"game_state","data":st})
                elif phase!=last:
                    await ws.send_json({"type":"phase_change","data":st})
                if st["bets"]!=last_bets:
                    await ws.send_json({"type":"bets_delta","data":st})
                if st["phase"]=="crashed" and phase!=last:
                    await ws.send_json({"type":"round_end","data":st})
                if st["phase"]=="playing":
                    await ws.send_json({"type":"multiplier_update","data":{"multiplier":st["multiplier"]}})
                last=phase;last_bets=st["bets"]
                try:
                    msg=await asyncio.wait_for(ws.receive(),timeout=.2)
                    if msg.type in (web.WSMsgType.CLOSE,web.WSMsgType.CLOSED,web.WSMsgType.ERROR):break
                    if msg.type==web.WSMsgType.TEXT and msg.data=="ping":await ws.send_str("pong")
                except asyncio.TimeoutError: pass
        except (ConnectionResetError,RuntimeError): pass
        return ws

def register(app,engine,root=None):
    root=Path(root or Path(__file__).parent/"web"/"advance")
    async def index(request):
        return web.FileResponse(root/"index.html")
    app.router.add_get("/",index)
    for game in GAMES: app.router.add_get("/"+game,index)
    app.router.add_get("/games",index)
    app.router.add_get("/contest",index)
    app.router.add_static("/static",root/"static",show_index=False)
    app.router.add_static("/js",root/"js",show_index=False)
    app.router.add_get("/ws/crash",engine.websocket)
    app.router.add_post("/api/auth/verify",engine.api)
    for p in ("/api/deposit","/api/contest","/api/stats/recent-wins","/api/admin/gifts","/api/wallet"):
        app.router.add_get(p,engine.api)
    for p in ("/api/deposit/invoice","/api/admin/gift-delivery","/api/wallet/invoice"):
        app.router.add_post(p,engine.api)
    for g in GAMES:
        for action in ({"crash":("state","my-bets","bet","cashout"),"mines":("active","start","reveal","cashout"),
            "tower":("active","start","reveal","cashout"),"balloon":("active","start","pump","cashout"),
            "fishing":("active","start","hook","finish"),"puck":("active","start","throw")}[g]):
            method="GET" if action in ("active","state","my-bets") else "POST"
            app.router.add_route(method,"/api/"+g+"/"+action,engine.api)


def admin_ids_from_env():
    values=os.getenv("ADVANCE_GIFT_ADMIN_IDS") or os.getenv("ADMIN_IDS") or os.getenv("ADMIN_ID","")
    return {int(x) for x in values.replace(";",",").split(",") if x.strip().isdigit() and int(x)>0}

async def gift_command(update,context):
    """Private administrator-only command. Defaults to simulation."""
    if not update.effective_message or not update.effective_chat or update.effective_chat.type!="private":
        return
    engine=context.application.bot_data.get("advance_engine")
    if not engine or not update.effective_user or update.effective_user.id not in engine.admins:
        return
    args=context.args or []
    if len(args) not in (3,4) or (len(args)==4 and args[3]!="SEND"):
        await update.effective_message.reply_text("Использование: /sendgift USER_ID GIFT_ID REQUEST_ID [SEND]. Без SEND выполняется симуляция, без списания.")
        return
    try:
        body={"user_id":int(args[0]),"gift_id":args[1],"request_id":args[2]}
        if len(args)==4: body.update(live=True,confirm="SEND")
        result=await engine.gift(update.effective_user.id,body)
        await update.effective_message.reply_text("Режим: "+result["mode"]+"; статус: "+result["status"]+". Повторите тот же REQUEST_ID только для проверки статуса.")
    except (ValueError,Refusal):
        await update.effective_message.reply_text("Запрос отклонён. Проверьте параметры, права и режим.")
