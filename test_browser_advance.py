"""Optional local Chrome smoke test. Uses synthetic Telegram initData and a temporary DB."""
import asyncio
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import urlencode

import requests
import websocket

from test_advance import signed, FakeBot
import webapp
import database

CHROME=Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")

def browser(port,profile):
    proc=subprocess.Popen([str(CHROME),"--headless=new","--remote-debugging-port=0",
        "--user-data-dir="+str(profile),"--window-size=412,915","--no-first-run",
        "--disable-background-networking","--disable-sync","--disable-extensions",
        "--use-angle=swiftshader","--enable-unsafe-swiftshader","about:blank"],
        stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    ws=None
    try:
        for _ in range(100):
            p=profile/"DevToolsActivePort"
            if p.exists():break
            time.sleep(.1)
        debug_port=int(p.read_text().splitlines()[0])
        page=next(x for x in requests.get(f"http://127.0.0.1:{debug_port}/json/list",timeout=3).json() if x["type"]=="page")
        ws=websocket.create_connection(page["webSocketDebuggerUrl"],timeout=10,suppress_origin=True)
        seq=0; exceptions=[]; missing=[]
        def cmd(method,params=None):
            nonlocal seq
            seq+=1; ident=seq
            ws.send(json.dumps({"id":ident,"method":method,"params":params or {}}))
            while True:
                data=json.loads(ws.recv())
                if data.get("id")==ident:
                    if "error" in data: raise RuntimeError(data["error"])
                    return data.get("result",{})
                if data.get("method")=="Runtime.exceptionThrown":
                    exc=data["params"]["exceptionDetails"]
                    exceptions.append(exc.get("exception",{}).get("description",exc.get("text")))
                if data.get("method")=="Network.responseReceived":
                    r=data["params"]["response"]
                    if r["status"]>=400:missing.append((r["status"],r["url"].split("?")[0]))
        def evaluate(expression):
            result=cmd("Runtime.evaluate",{"expression":expression,"returnByValue":True})
            if "exceptionDetails" in result:raise RuntimeError(result["exceptionDetails"].get("text"))
            return result.get("result",{}).get("value")
        def wait(expr,seconds=15):
            end=time.monotonic()+seconds
            while time.monotonic()<end:
                if evaluate(expr):return
                time.sleep(.25)
            raise AssertionError("timeout: "+expr+"; state="+str(evaluate("typeof app==='object'&&app?{signed:app._signedIn,route:app.currentRoute,phase:app.currentGame?.phase}:null")))
        cmd("Runtime.enable");cmd("Network.enable");cmd("Page.enable")
        cmd("Emulation.setDeviceMetricsOverride",{"width":390,"height":844,"deviceScaleFactor":1,"mobile":True})
        url=f"http://127.0.0.1:{port}/#"+urlencode({"tgWebAppData":signed(101),"tgWebAppVersion":"8.0","tgWebAppPlatform":"tdesktop"})
        cmd("Page.navigate",{"url":url})
        wait("typeof app!=='undefined' && !!app?._signedIn && app.currentRoute==='home'")
        wait("document.querySelector(\'#game-balance-stars\').textContent.replace(/\s/g,\'\')===\'1000\'")
        print("PASS Chrome initial Mini App home, signed Telegram login and actual wallet display",flush=True)
        for g in ("mines","tower","balloon","fishing","puck","crash"):
            evaluate("app.navigate("+json.dumps(g)+")")
            if g=="crash":
                wait("app.currentRoute==='crash' && !!app.currentGame?.initialStateReceived")
            else:
                wait("app.currentRoute==="+json.dumps(g)+" && app.currentGame?.phase==='setup'")
            for width,height in ((390,844),(375,667),(360,568),(320,480)):
                cmd("Emulation.setDeviceMetricsOverride",{"width":width,"height":height,"deviceScaleFactor":1,"mobile":True})
                time.sleep(.4)
                evaluate("window.dispatchEvent(new Event('resize'))")
                cmd("Page.captureScreenshot",{"format":"png","fromSurface":True})
                for _ in range(25):
                    if evaluate("document.querySelector('#app').getBoundingClientRect().bottom<=innerHeight+2"): break
                    time.sleep(.15)
                    evaluate("window.dispatchEvent(new Event('resize'))")
                info=evaluate("""(()=>{const a=document.querySelector('#app').getBoundingClientRect(), c=document.querySelector('.game-console');if(!c)return null;const r=c.getBoundingClientRect();return {appBottom:a.bottom,consoleBottom:r.bottom,viewport:innerHeight,visual:visualViewport.height,bodyHeight:getComputedStyle(document.body).height,htmlHeight:getComputedStyle(document.documentElement).height,appHeight:getComputedStyle(document.querySelector(\'#app\')).height,lootHeight:getComputedStyle(document.documentElement).getPropertyValue(\'--loot-viewport-height\'),dvh:CSS.supports(\'height:100dvh\'),bodyInline:document.body.style.cssText,appInline:document.querySelector(\'#app\').style.cssText,bodyMin:getComputedStyle(document.body).minHeight,appMin:getComputedStyle(document.querySelector(\'#app\')).minHeight}})()""")
                assert info and info["appBottom"]<=info["viewport"]+2 and info["consoleBottom"]<=info["viewport"]+2,(g,width,height,info)
                # The dock may scroll inside its own console on extremely short screens; it must be reachable.
                reachable=evaluate("""(()=>{const c=document.querySelector('.game-console'),d=c?.querySelector('.game-dock');if(!d)return true;c.scrollTop=c.scrollHeight;const r=d.getBoundingClientRect(),b=c.getBoundingClientRect();return r.bottom<=Math.min(b.bottom,innerHeight)+2&&r.top>=b.top-2})()""")
                assert reachable,(g,width,height,"dock clipped")
            cmd("Emulation.setDeviceMetricsOverride",{"width":390,"height":844,"deviceScaleFactor":1,"mobile":True})
            print("PASS Chrome "+g+" mounted and dock reachable at 4 viewport sizes",flush=True)
            if g=="mines":
                wait("!document.querySelector('#mines-action-btn').disabled")
                evaluate("document.querySelector('#mines-action-btn').click()")
                wait("app.currentGame?.phase==='playing'")
                print("PASS Chrome Mines start from visible action button",flush=True)
        evaluate("app.navigate('contest')")
        wait("app.currentRoute==='contest'")
        print("PASS Chrome contest tab; status inactive by design",flush=True)
        print("Browser uncaught exceptions:",len(exceptions),flush=True)
        for x in exceptions:print(x[:350],flush=True)
        print("HTTP errors:",sorted(set(missing)),flush=True)
        assert not exceptions
    finally:
        if ws:ws.close()
        proc.terminate()
        try:proc.wait(8)
        except subprocess.TimeoutExpired:proc.kill();proc.wait()

async def main():
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        database.DB_NAME=str(Path(tmp)/"legacy-test.db")
        os.environ["ADVANCE_DB_PATH"]=str(Path(tmp)/"practice.sqlite3")
        os.environ["PORT"]="0"
        await database.init_db()
        await database.add_user_if_not_exists(101,"test")
        await database.update_user_balance(101,123)
        fake=SimpleNamespace(bot=FakeBot(),bot_data={})
        await webapp.start(fake, practice=True)
        try:
            port=fake.bot_data["web_runner"].addresses[0][1]
            await asyncio.to_thread(browser,port,Path(tmp)/"chrome")
        finally:await webapp.stop(fake)
if __name__=="__main__":asyncio.run(main())
