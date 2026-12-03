"""Offline test of closed bot + all games using one nonredeemable ledger."""
import asyncio
import json
import os
import sqlite3
from contextlib import closing
import tempfile
from pathlib import Path
from types import SimpleNamespace
import aiohttp
from test_advance import signed, hdr, FakeBot
import advance
import closed_test
import database
import webapp

async def run():
    direct=closed_test.mini_app_keyboard("https://t.me/lootstarssbot/lootstars").inline_keyboard[0][0]
    assert direct.url=="https://t.me/lootstarssbot/lootstars" and direct.web_app is None
    web_button=closed_test.mini_app_keyboard("https://example.com/miniapp").inline_keyboard[0][0]
    assert web_button.web_app.url=="https://example.com/miniapp" and web_button.url is None
    original=database.DB_NAME
    with tempfile.TemporaryDirectory() as tmp:
        production=Path(tmp)/"untouched.db"
        with closing(sqlite3.connect(production)) as db, db:
            db.execute("CREATE TABLE users(user_id INTEGER PRIMARY KEY,balance INTEGER)")
            db.execute("INSERT INTO users VALUES(101,9876)")
        database.DB_NAME=str(production)
        try:
            await closed_test.prepare_database(production)
            raise AssertionError("existing production path accepted")
        except ValueError: pass
        path=Path(tmp)/"closed.sqlite3"
        now=[3000001.]
        bot=FakeBot()
        app=SimpleNamespace(bot=bot,bot_data={})
        os.environ["PORT"]="0"
        await closed_test.start(app,path,admins={101},clock=lambda:now[0])
        try:
            port=app.bot_data["web_runner"].addresses[0][1]
            engine=app.bot_data["advance_engine"]
            async with aiohttp.ClientSession() as c:
                async def call(method,p,b=None,uid=101,expected=200):
                    async with c.request(method,f"http://127.0.0.1:{port}"+p,headers=hdr(uid),json=b) as r:
                        assert r.status==expected,(p,r.status,await r.text())
                        return await r.json() if expected!=403 else None
                auth=await call("POST","/api/auth/verify",{"initData":signed(101)})
                assert auth["user"]["balances"]["stars"]==10000 and auth["closed_environment"]
                other=await call("POST","/api/auth/verify",{"initData":signed(102)},uid=102)
                assert other["user"]["balances"]["stars"]==10000
                assert (await call("POST","/api/auth/verify",{"initData":signed(102)},uid=102))["user"]["balances"]["stars"]==10000
                await closed_test.ensure_user(103)
                assert await database.get_user_balance(103)==10000
                await closed_test.ensure_user(103)
                assert await database.get_user_balance(103)==10000
                replies=[]
                async def reply_text(message,**kwargs): replies.append(message)
                upd=SimpleNamespace(effective_user=SimpleNamespace(id=101),effective_chat=SimpleNamespace(type="private"),
                    effective_message=SimpleNamespace(reply_text=reply_text),update_id=1234)
                ctx=SimpleNamespace(args=["101","1000"])
                menus=[]
                async def capture_menu(message,**kwargs): menus.append(kwargs["reply_markup"])
                visitor=SimpleNamespace(effective_user=SimpleNamespace(id=102),effective_chat=SimpleNamespace(type="private"),
                    effective_message=SimpleNamespace(reply_text=capture_menu))
                await closed_test.home(visitor,SimpleNamespace(application=SimpleNamespace(bot_data={"mini_app_url":"https://t.me/lootstarssbot/lootstars"})))
                assert menus[0].inline_keyboard[0][0].url=="https://t.me/lootstarssbot/lootstars"
                await closed_test.grant(upd,ctx)
                await closed_test.grant(upd,ctx)
                assert await database.get_user_balance(101)==11000
                assert (await call("GET","/api/wallet"))["balance"]==11000
                async def start(g,**opts):
                    before=await database.get_user_balance(101)
                    a=await call("POST","/api/"+g+"/start",{"currency":"stars","bet_amount":10,**opts})
                    assert a["new_balance"]==before-10==await database.get_user_balance(101)
                    return a
                async def step(g,a,action,**opts):
                    b=await call("POST","/api/"+g+"/"+action,{"game_id":a["game_id"],**opts})
                    assert b["new_balance"]==await database.get_user_balance(101)
                    return b
                a=await start("mines",mines_count=3)
                with engine.db() as db:
                    traps=json.loads(db.execute("SELECT state FROM practice_games WHERE id=?",(a["game_id"],)).fetchone()[0])["traps"]
                safe=next(i for i in range(25) if i not in traps)
                await step("mines",a,"reveal",row=safe//5,col=safe%5)
                before=await database.get_user_balance(101)
                x=await step("mines",a,"cashout")
                y=await step("mines",a,"cashout")
                assert x["new_balance"]==y["new_balance"]==before+x["payout"]
                a=await start("tower")
                with engine.db() as db:
                    safe=(json.loads(db.execute("SELECT state FROM practice_games WHERE id=?",(a["game_id"],)).fetchone()[0])["traps"][0]+1)%3
                await step("tower",a,"reveal",row=0,col=safe)
                await step("tower",a,"cashout")
                a=await start("balloon")
                x=await step("balloon",a,"pump")
                if not x.get("popped"): await step("balloon",a,"cashout")
                a=await start("fishing",depth="1")
                now[0]+=4
                await step("fishing",a,"hook")
                await step("fishing",a,"finish",outcome="landed")
                a=await start("puck",difficulty="2")
                await step("puck",a,"throw",angle=-1.57,power=.3)
                now[0]=3000001.
                st=await call("GET","/api/crash/state")
                with engine.db() as db:
                    db.execute("UPDATE practice_crash_round SET point=3 WHERE id=?",(st["round_id"],))
                before=await database.get_user_balance(101)
                body={"amount":10,"currency":"stars","request_id":"shared-crash-1"}
                a=await call("POST","/api/crash/bet",body)
                b=await call("POST","/api/crash/bet",body)
                assert a["bet_id"]==b["bet_id"] and a["new_balance"]==b["new_balance"]==before-10
                now[0]=3000017.
                a=await call("POST","/api/crash/cashout",{"bet_id":a["bet_id"]})
                assert a["new_balance"]==await database.get_user_balance(101)
                assert (await call("GET","/api/deposit"))["balances"]["stars"]==await database.get_user_balance(101)
                await call("POST","/api/deposit/invoice",{"amount":50},expected=400)
                await call("POST","/api/wallet/invoice",{"amount":50},expected=400)
                await call("POST","/api/admin/gift-delivery",{"user_id":101,"gift_id":"1","request_id":"never-send","live":True,"confirm":"SEND"},expected=400)
                await call("GET","/api/admin/gifts",expected=400)
                with engine.db() as db:
                    assert db.execute("SELECT COUNT(*) FROM practice_wallet").fetchone()[0]==0
                    assert db.execute("SELECT COUNT(*) FROM deposit_orders").fetchone()[0]==0
                assert not bot.calls
                await closed_test.no_withdraw(upd,ctx)
                assert "отключены" in replies[-1]
                end=await database.get_user_balance(101)
                assert (await call("POST","/api/auth/verify",{"initData":signed(101)}))["user"]["balances"]["stars"]==end
                await database.update_user_balance(102, -10000, relative=True)
                assert (await call("GET","/api/wallet",uid=102))["balance"]==0
                print("PASS 10000 opening balance for all users, admin grant once, all six games debit/credit one users.balance, duplicate settlement, payments and gifts blocked")
        finally: await webapp.stop(app)
        with closing(sqlite3.connect(production)) as db, db:
            assert db.execute("SELECT balance FROM users WHERE user_id=101").fetchone()[0]==9876
        database.DB_NAME=str(production)
        await closed_test.prepare_database(path)
        assert await database.get_user_balance(101)==end
        assert await database.get_user_balance(102)==0
        print("PASS isolated database, original balance unchanged, shared balance persists after restart")
    database.DB_NAME=original

if __name__=="__main__":asyncio.run(run())
