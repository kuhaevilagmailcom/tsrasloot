import asyncio
import os
import tempfile
import unittest
from types import SimpleNamespace
from pathlib import Path
from unittest.mock import AsyncMock

os.environ['BOT_TOKEN']='123:offline'
os.environ['ADMIN_IDS']='101'
os.environ['LOOT_CLOSED_TEST']='0'
import database
import player_services
import wallet_requests
import arcade
import advance
import bot_views
import bot_sessions
import service_bot
from telegram.ext import ApplicationHandlerStop

class BotRegression(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.original=database.DB_NAME
        database.DB_NAME=str(Path(self.temp.name)/'ledger.db')
        await database.init_db()
        player_services.init()
        await wallet_requests.init()
        await arcade.init()
        advance.Engine(database.DB_NAME,lambda _:None,admins={101},live_wallet=True)
        bot_views.init()
        bot_sessions.init()
        await database.add_user_if_not_exists(101,'owner')
        await database.add_user_if_not_exists(202,'player')
        await database.update_user_balance(202,100)
        self.context=SimpleNamespace(user_data={},bot=SimpleNamespace(send_message=AsyncMock()))

    async def asyncTearDown(self):
        database.DB_NAME=self.original
        self.temp.cleanup()

    def update(self,uid=202,data='svc:home',text=None):
        message=SimpleNamespace(reply_text=AsyncMock(),text=text)
        query=None if text else SimpleNamespace(data=data,answer=AsyncMock(),edit_message_text=AsyncMock())
        return SimpleNamespace(effective_user=SimpleNamespace(id=uid),effective_chat=SimpleNamespace(type='private',id=uid),
                               callback_query=query,effective_message=message)

    async def call(self,update):
        handler=service_bot.session_handler(service_bot.text if not update.callback_query else service_bot.callback)
        try:await handler(update,self.context)
        except ApplicationHandlerStop:pass

    async def test_stale_menu_does_not_change_flow(self):
        await self.call(self.update())
        version=self.context.user_data['account_view']
        await self.call(self.update(data='sv2:'+version+':withdraw'))
        self.assertEqual(self.context.user_data['account_flow']['step'],'amount')
        await self.call(self.update(data='sv2:'+version+':home'))
        self.assertEqual(self.context.user_data['account_flow']['step'],'amount')

    async def test_flow_restored_after_restart(self):
        await self.call(self.update(data='svc:withdraw'))
        self.context.user_data={}
        await self.call(self.update(text='100'))
        self.assertEqual(self.context.user_data['account_flow']['step'],'method')

    async def test_navigation_cancels_input(self):
        await self.call(self.update(data='svc:withdraw'))
        version=self.context.user_data['account_view']
        await self.call(self.update(data='sv2:'+version+':home'))
        self.assertNotIn('account_flow',self.context.user_data)

    async def test_concurrent_reservations_cannot_overspend(self):
        results=await asyncio.gather(
            wallet_requests.create(202,'request-one',100,'manual','details'),
            wallet_requests.create(202,'request-two',100,'manual','details'),return_exceptions=True)
        self.assertEqual(sum(isinstance(x,dict) for x in results),1)
        self.assertEqual(await database.get_user_balance(202),0)
        request=next(x for x in results if isinstance(x,dict))
        await asyncio.gather(*(wallet_requests.transition(request['id'],101,'rejected') for _ in range(3)))
        self.assertEqual(await database.get_user_balance(202),100)

    async def test_private_ticket_and_admin_recheck(self):
        tid=player_services.ticket(202,'payment issue')
        with self.assertRaises(ValueError):bot_views.detail('support',tid,303)
        with self.assertRaises(ValueError):await service_bot.require_admin(202)

    async def test_filters_and_old_payment_date(self):
        await database.create_deposit_order('receipt',202,10)
        rows=bot_views.list_rows('payments',filters={'user':'@player','status':'pending'})
        self.assertEqual(len(rows),1)
        self.assertIsNotNone(rows[0]['created'])
        self.assertEqual(bot_views.list_rows('payments',filters={'status':'paid'}),[])

    async def test_cancel_and_start_clear_pending_flow(self):
        await self.call(self.update(data='svc:withdraw'))
        await service_bot.session_handler(service_bot.leave)(self.update(text='/start'),self.context)
        self.assertNotIn('account_flow',bot_sessions.read(202))

    async def test_nontext_input_preserves_flow(self):
        await self.call(self.update(data='svc:withdraw'))
        with self.assertRaises(ApplicationHandlerStop):
            await service_bot.session_handler(service_bot.unexpected)(self.update(text='photo'),self.context)
        self.assertEqual(self.context.user_data['account_flow']['step'],'amount')

    async def test_daily_bonus_is_one_and_atomic(self):
        outcomes=await asyncio.gather(*(database.claim_daily_bonus(202) for _ in range(4)))
        self.assertEqual(sum(outcomes),1)
        self.assertEqual(await database.get_user_balance(202),101)
        self.assertFalse(await database.can_claim_daily_bonus(202))

    async def test_withdraw_below_minimum_rejected(self):
        with self.assertRaises(ValueError):
            await wallet_requests.create(202,'small-withdrawal',99,'manual','details')
        self.assertEqual(await database.get_user_balance(202),100)

if __name__=='__main__':unittest.main()
