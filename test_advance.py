"""Offline end-to-end migration checks. No request goes to Telegram."""
import asyncio
import hashlib
import hmac
import json
import os
import tempfile
import time
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import urlencode

import aiohttp
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

TEST_TOKEN="offline-fixture-only"
os.environ["BOT_TOKEN"]=TEST_TOKEN
os.environ["TELEGRAM_TOKEN"]=TEST_TOKEN
os.environ["ADMIN_IDS"]="101"
os.environ["ADMIN_ID"]="101"
os.environ["ADVANCE_GIFT_ADMIN_IDS"]="101"
os.environ["ADVANCE_ENABLE_REAL_GIFTS"]="0"

import advance
import webapp
import database
import payments

def signed(uid,age=0):
    data={"auth_date":str(int(time.time())-age),"user":json.dumps({"id":uid,"first_name":"Test"},separators=(",",":"))}
    check="\n".join(f"{k}={v}" for k,v in sorted(data.items()))
    key=hmac.new(b"WebAppData",TEST_TOKEN.encode(),hashlib.sha256).digest()
    data["hash"]=hmac.new(key,check.encode(),hashlib.sha256).hexdigest()
    return urlencode(data)

def hdr(uid=101):
    return {"Authorization":"TelegramWebApp "+signed(uid)}

class FakeBot:
    def __init__(self):self.calls=[]
    async def create_invoice_link(self,**kwargs):
        self.invoice=kwargs
        return "https://t.me/$offline-test"
    async def send_invoice(self,**kwargs):
        self.chat_invoice=kwargs
    async def send_message(self,**kwargs):
        self.receipt=kwargs
    async def get_available_gifts(self):
        self.calls.append(("getAvailableGifts",))
        return SimpleNamespace(gifts=[SimpleNamespace(id="1",star_count=10)])
    async def send_gift(self,**kwargs):
        self.calls.append(("sendGift",kwargs))
        return True

async def run():
    with tempfile.TemporaryDirectory() as tmp:
        bot=FakeBot(); now=[3000001.]
        database.DB_NAME=str(Path(tmp)/"wallet-test.db")
        await database.init_db()
        await database.add_user_if_not_exists(101,"test")
        await database.add_user_if_not_exists(102,"other")
        await database.update_user_balance(101,123)
        os.environ["ADVANCE_ENABLE_REAL_DEPOSITS"]="0"
        path=Path(tmp)/"practice.sqlite3"
        engine=advance.Engine(path,webapp.authenticate,bot,{101},True,clock=lambda:now[0],practice=True)
        app=web.Application()
        advance.register(app,engine)
        async with TestClient(TestServer(app)) as c:
            async def call(method,path,body=None,uid=101,expected=200):
                r=await c.request(method,path,headers=hdr(uid),json=body)
                assert r.status==expected,(path,r.status,await r.text())
                return await r.json()
            r=await c.get("/")
            assert r.status==200 and "game-balance-stars" in await r.text()
            for g in advance.GAMES:
                r=await c.get("/"+g);assert r.status==200,g
                r=await c.get("/static/games/"+g+"/"+g+".js");assert r.status==200,g
            for p in ("/static/app.js","/static/styles.css","/js/telegram-web-app.js"):
                r=await c.get(p);assert r.status==200,p
            r=await c.post("/api/auth/verify",json={"initData":signed(101)+"x"});assert r.status==401
            r=await c.post("/api/auth/verify",json={"initData":signed(101,172800)});assert r.status==401
            r=await c.get("/api/mines/active");assert r.status==401
            a=await call("POST","/api/auth/verify",{"initData":signed(101)})
            assert a["user"]["balances"]["stars"]==1000
            print("PASS static assets, all routes, signed initData, forged/expired/absent rejection")
            async def start(g,**opt):
                a=await call("POST","/api/"+g+"/start",{"currency":"stars","bet_amount":10,**opt})
                assert a["success"]; return a
            async def step(g,a,action,**opt):
                return await call("POST","/api/"+g+"/"+action,{"game_id":a["game_id"],**opt})
            a=await start("mines",mines_count=3)
            assert "traps" not in a and "grid" not in a
            with engine.db() as db:
                row=db.execute("SELECT state FROM practice_games WHERE id=?",(a["game_id"],)).fetchone()
                safe=next(i for i in range(25) if i not in json.loads(row[0])["traps"])
            await call("POST","/api/mines/reveal",{"game_id":a["game_id"],"row":safe//5,"col":safe%5},uid=102,expected=400)
            x=await step("mines",a,"reveal",row=safe//5,col=safe%5)
            assert x["current_multiplier"]>1 and not x.get("is_mine")
            x=await step("mines",a,"cashout");y=await step("mines",a,"cashout")
            assert x["payout"]==y["payout"] and x["new_balance"]==y["new_balance"]
            a=await start("tower")
            with engine.db() as db:
                row=db.execute("SELECT state FROM practice_games WHERE id=?",(a["game_id"],)).fetchone()
                safe=(json.loads(row[0])["traps"][0]+1)%3
            x=await step("tower",a,"reveal",row=0,col=safe);assert x["current_row"]==1
            x=await step("tower",a,"cashout");assert x["payout"]>10
            a=await start("balloon")
            x=await step("balloon",a,"pump")
            if not x.get("popped"):
                x=await step("balloon",a,"cashout");assert x["payout"]>10
            a=await start("fishing",depth="1")
            now[0]+=4
            x=await step("fishing",a,"hook");assert x["stage"]=="fight"
            x=await step("fishing",a,"finish",outcome="landed");assert x["outcome"]=="landed"
            a=await start("puck",difficulty="2")
            x=await step("puck",a,"throw",angle=-1.57,power=.3)
            assert x["result"] in ("win","lose")
            print("PASS Mines, Tower, Balloon, Fishing, Puck: start/action/settlement, cross-user denial, duplicate settlement")
            # Crash deterministic phase/time fixture: betting, then manual settlement.
            now[0]=3000001.
            x=await call("GET","/api/crash/state");assert x["phase"]=="betting"
            with engine.db() as db:db.execute("UPDATE practice_crash_round SET point=3 WHERE id=?",(x["round_id"],))
            a=await call("POST","/api/crash/bet",{"amount":10,"currency":"stars","request_id":"offline-crash-1"})
            b=await call("POST","/api/crash/bet",{"amount":10,"currency":"stars","request_id":"offline-crash-1"})
            assert a["bet_id"]==b["bet_id"] and a["new_balance"]==b["new_balance"]
            ws=await c.ws_connect("/ws/crash")
            first=await ws.receive_json(timeout=3);assert first["type"]=="game_state"
            await ws.send_str("ping")
            for _ in range(6):
                msg=await ws.receive(timeout=3)
                if msg.data=="pong":break
            else:raise AssertionError("no websocket pong")
            now[0]=3000017.
            x=await call("POST","/api/crash/cashout",{"bet_id":a["bet_id"]})
            y=await call("POST","/api/crash/cashout",{"bet_id":a["bet_id"]})
            assert x["won_amount"]>10 and x["new_balance"]==y["new_balance"]
            await ws.close()
            print("PASS Crash round, websocket, heartbeat, duplicate bet/cashout")
            a=await call("GET","/api/deposit")
            await call("POST","/api/deposit/invoice",{"amount":10},expected=400)
            b=await call("GET","/api/deposit")
            assert a["balances"]==b["balances"]
            assert (await call("GET","/api/contest"))["status"]=="none"
            assert (await call("GET","/api/stats/recent-wins"))["success"]
            body={"user_id":102,"gift_id":"1","request_id":"test-gift-dry"}
            await call("POST","/api/admin/gift-delivery",body,uid=102,expected=400)
            x=await call("POST","/api/admin/gift-delivery",body)
            y=await call("POST","/api/admin/gift-delivery",body)
            assert x==y and x["status"]=="simulated" and not bot.calls
            live={**body,"request_id":"test-gift-adapter","live":True,"confirm":"SEND"}
            x=await call("POST","/api/admin/gift-delivery",live)
            y=await call("POST","/api/admin/gift-delivery",live)
            assert x==y and x["status"]=="sent" and len(bot.calls)==2
            assert bot.calls[1]==("sendGift",{"user_id":102,"gift_id":"1"})
            assert (await call("GET","/api/admin/gifts"))["mode"]=="dry_run"
            # Test bot command from private administrator chat with fake message and no Telegram transport.
            replies=[]
            async def reply_text(message):replies.append(message)
            msg=SimpleNamespace(reply_text=reply_text)
            update=SimpleNamespace(effective_message=msg,effective_chat=SimpleNamespace(type="private"),effective_user=SimpleNamespace(id=101))
            context=SimpleNamespace(application=SimpleNamespace(bot_data={"advance_engine":engine}),args=["102","1","test-bot-command"])
            await advance.gift_command(update,context)
            assert "simulated" in replies[0] and len(bot.calls)==2
            print("PASS deposit locked, admin-only dry-run gift, mocked official getAvailableGifts/sendGift, duplicate blocked, bot command")
            old=await call("GET","/api/deposit")
            restored=advance.Engine(path,webapp.authenticate,bot,{101},False)
            with restored.db() as db:assert advance.balance(db,101)==old["balances"]["stars"]
            print("PASS persisted practice balance after restart")
            w=await call("GET","/api/wallet")
            assert w["balance"]==123 and not w["deposit_enabled"] and not w["games_use_balance"]
            invoice={"amount":50,"confirm":"LEGACY_WALLET"}
            await call("POST","/api/wallet/invoice",invoice,expected=400)
            os.environ["ADVANCE_ENABLE_REAL_DEPOSITS"]="1"
            await call("POST","/api/wallet/invoice",{"amount":50},expected=400)
            x=await call("POST","/api/wallet/invoice",invoice)
            assert x["link"]=="https://t.me/$offline-test"
            payload=bot.invoice["payload"]
            assert bot.invoice["currency"]=="XTR" and bot.invoice["prices"][0].amount==50
            assert (await call("GET","/api/wallet"))["balance"]==123
            answers=[]
            async def answer(**kw):answers.append(kw)
            query=SimpleNamespace(invoice_payload=payload,from_user=SimpleNamespace(id=102),total_amount=50,currency="XTR",answer=answer)
            context=SimpleNamespace(bot=bot)
            await payments.precheckout_callback(SimpleNamespace(pre_checkout_query=query),context)
            assert answers[-1]["ok"] is False
            query.from_user.id=101
            await payments.precheckout_callback(SimpleNamespace(pre_checkout_query=query),context)
            assert answers[-1]["ok"] is True
            assert (await call("GET","/api/wallet"))["balance"]==123
            payment=SimpleNamespace(invoice_payload=payload,total_amount=50,currency="XTR",telegram_payment_charge_id="offline-charge-1")
            update=SimpleNamespace(effective_user=SimpleNamespace(id=101),message=SimpleNamespace(successful_payment=payment),effective_chat=SimpleNamespace(type="private"))
            await payments.successful_payment_callback(update,context)
            await payments.successful_payment_callback(update,context)
            assert (await call("GET","/api/wallet"))["balance"]==173
            assert (await call("GET","/api/wallet",uid=102))["balance"]==0
            assert (await call("GET","/api/deposit"))["balances"]==old["balances"]
            os.environ["ADVANCE_ENABLE_REAL_DEPOSITS"]="0"
            print("PASS XTR invoice, precheckout user validation, successful_payment credit, duplicate rejection, isolated actual wallet")
        # Start actual existing web bridge on a temporary local port with isolated DB.
        database.DB_NAME=str(Path(tmp)/"legacy-test.db")
        os.environ["ADVANCE_DB_PATH"]=str(Path(tmp)/"bridge-practice.sqlite3")
        os.environ["PORT"]="0"
        os.environ["ADVANCE_ENABLE_REAL_DEPOSITS"]="1"
        await database.init_db()
        await database.add_user_if_not_exists(101,"test")
        await database.update_user_balance(101,123)
        fake_app=SimpleNamespace(bot=bot,bot_data={})
        await webapp.start(fake_app)
        try:
            port=fake_app.bot_data["web_runner"].addresses[0][1]
            async with aiohttp.ClientSession() as session:
                for p in ("/","/legacy","/healthz"):
                    async with session.get(f"http://127.0.0.1:{port}"+p) as r:
                        assert r.status==200,(p,r.status)
                async with session.post(f"http://127.0.0.1:{port}/api/auth/verify",json={"initData":signed(101)}) as r:
                    auth=await r.json()
                    assert r.status==200 and auth["success"] and auth["user"]["balances"]["stars"]==123
                    assert auth["games_available"] is True
                    assert auth["deposit"]["currencies"]["stars"]["min"]==1
                async with session.post(f"http://127.0.0.1:{port}/api/auth/verify",json={"initData":signed(102)}) as r:
                    assert r.status==200 and (await r.json())["user"]["balances"]["stars"]==0
                async with session.post(f"http://127.0.0.1:{port}/api/mines/start",headers=hdr(101),json={"bet_amount":10,"mines_count":3}) as r:
                    assert r.status==200, await r.text()
                assert await database.get_user_balance(101)==113
                async with session.post(f"http://127.0.0.1:{port}/api/deposit/invoice",headers=hdr(101),json={"amount":37}) as r:
                    assert r.status==200 and (await r.json())["link"]=="https://t.me/$offline-test"
                payment=SimpleNamespace(invoice_payload=bot.invoice["payload"],total_amount=37,currency="XTR",telegram_payment_charge_id="live-mode-offline-charge")
                update=SimpleNamespace(effective_user=SimpleNamespace(id=101),message=SimpleNamespace(successful_payment=payment),effective_chat=SimpleNamespace(type="private"))
                await payments.successful_payment_callback(update,SimpleNamespace(bot=bot))
                await payments.successful_payment_callback(update,SimpleNamespace(bot=bot))
                async with session.get(f"http://127.0.0.1:{port}/api/deposit?after=0",headers=hdr(101)) as r:
                    result=await r.json()
                    assert result["balances"]["stars"]==150 and result["deposits"][0]["amount"]==37
                assert await database.get_user_balance(101)==150
                chat=SimpleNamespace(id=101,type="private")
                payer=SimpleNamespace(id=101,username="player")
                chat_update=SimpleNamespace(effective_user=payer,effective_chat=chat)
                await payments.create_and_send_payment_link(chat_update,SimpleNamespace(bot=bot),13)
                assert bot.chat_invoice["currency"]=="XTR" and bot.chat_invoice["prices"][0].amount==13
                chat_payment=SimpleNamespace(invoice_payload=bot.chat_invoice["payload"],total_amount=13,currency="XTR",telegram_payment_charge_id="chat-offline-charge")
                await payments.successful_payment_callback(
                    SimpleNamespace(effective_user=payer,message=SimpleNamespace(successful_payment=chat_payment),effective_chat=chat),
                    SimpleNamespace(bot=bot),
                )
                async with session.get(f"http://127.0.0.1:{port}/api/deposit?after=0",headers=hdr(101)) as r:
                    assert (await r.json())["balances"]["stars"]==163
                with fake_app.bot_data["advance_engine"].db() as db:
                    assert db.execute("SELECT COUNT(*) FROM practice_wallet").fetchone()[0]==0
            print("PASS production shared wallet, zero starting balance, game debit, Mini App XTR invoice and one credit")
        finally:await webapp.stop(fake_app)
    print("ALL OFFLINE INTEGRATION TESTS PASSED; NO REAL STAR CHARGES")
if __name__=="__main__":asyncio.run(run())
