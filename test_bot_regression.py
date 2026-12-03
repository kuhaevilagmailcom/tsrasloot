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
import test_coins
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

    async def test_stale_action_blocked_but_back_always_opens_home(self):
        await self.call(self.update())
        version=self.context.user_data['account_view']
        await self.call(self.update(data='sv2:'+version+':withdraw'))
        self.assertEqual(self.context.user_data['account_flow']['step'],'amount')
        await self.call(self.update(data='sv2:'+version+':promo'))
        self.assertEqual(self.context.user_data['account_flow']['step'],'amount')
        await self.call(self.update(data='sv2:'+version+':home'))
        self.assertNotIn('account_flow',self.context.user_data)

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

    def coin_body(self,action,**values):
        data=test_coins.settings()
        return {'action':action,'key':__import__('secrets').token_hex(16),
                **{k:data[k] for k in ('amount','campaign','enabled')},**values}

    async def test_auto_grants_concurrent_once_and_survive_restart(self):
        test_coins.execute(101,self.coin_body('test_toggle'))
        outcomes=await asyncio.gather(*(asyncio.to_thread(test_coins.claim,202) for _ in range(5)))
        self.assertEqual(sum(outcomes),10000)
        self.assertEqual(await database.get_user_balance(202),10100)
        await database.init_db()
        self.assertEqual(test_coins.claim(202),0)
        self.assertTrue(test_coins.settings()['enabled'])
        test_coins.execute(101,self.coin_body('test_toggle'))
        self.assertEqual(test_coins.claim(101),0)
        test_coins.execute(101,self.coin_body('test_toggle'))
        self.assertEqual(test_coins.claim(202),10000)

    async def test_mass_grant_is_atomic_idempotent_and_logged(self):
        body=self.coin_body('test_all')
        counts=await asyncio.gather(*(asyncio.to_thread(test_coins.execute,101,body) for _ in range(3)))
        self.assertEqual(counts,[2,2,2])
        self.assertEqual(await database.get_user_balance(202),10100)
        self.assertEqual(await database.get_user_balance(101),10000)
        with player_services.closing(player_services.connection()) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM service_audit WHERE action='test_all'").fetchone()[0],1)

    async def test_amount_edit_disables_and_stale_confirmation_rejected(self):
        test_coins.execute(101,self.coin_body('test_toggle'))
        old=self.coin_body('test_all')
        test_coins.execute(101,self.coin_body('test_amount',value=500))
        self.assertFalse(test_coins.settings()['enabled'])
        self.assertEqual(test_coins.settings()['amount'],500)
        with self.assertRaises(ValueError):test_coins.execute(101,old)
        self.assertEqual(test_coins.claim(202),0)
        test_coins.execute(101,self.coin_body('test_toggle'))
        self.assertEqual(test_coins.claim(202),500)

    async def test_test_grants_require_admin_and_confirmation(self):
        with self.assertRaises(ValueError):
            await service_bot.dispatch(self.update(),self.context,'test_all')
        await self.call(self.update(uid=101,data='svc:admin'))
        version=self.context.user_data['account_view']
        await self.call(self.update(uid=101,data='sv2:'+version+':test_all'))
        self.assertEqual(await database.get_user_balance(202),100)
        confirm=self.context.user_data['account_confirm']['token']
        version=self.context.user_data['account_view']
        await self.call(self.update(uid=101,data='sv2:'+version+':confirm:'+confirm))
        self.assertEqual(await database.get_user_balance(202),10100)

    async def test_main_menu_and_legacy_back_use_new_start(self):
        import handlers
        admin_update=self.update(uid=101)
        await handlers._show_main_menu(admin_update,self.context)
        self.assertIn('LOOT STARS',admin_update.callback_query.edit_message_text.call_args.args[0])
        markup=admin_update.callback_query.edit_message_text.call_args.kwargs['reply_markup']
        self.assertTrue(any('Админ-панель' in b.text for row in markup.inline_keyboard for b in row))
        player_update=self.update()
        await handlers.start_over(player_update,self.context)
        markup=player_update.callback_query.edit_message_text.call_args.kwargs['reply_markup']
        self.assertFalse(any('Админ-панель' in b.text for row in markup.inline_keyboard for b in row))
        self.assertIn('LOOT STARS',player_update.callback_query.edit_message_text.call_args.args[0])
        nested_update=self.update(data='main_menu_from_nested')
        with self.assertRaises(ApplicationHandlerStop):
            await service_bot.session_handler(service_bot.legacy)(nested_update,self.context)
        self.assertIn('LOOT STARS',nested_update.callback_query.edit_message_text.call_args.args[0])

    async def test_start_registers_player_and_grants_once(self):
        import handlers
        test_coins.execute(101,self.coin_body('test_toggle'))
        update=self.update(uid=303,text='/start')
        update.message=update.effective_message
        update.effective_user.username='new_player'
        await handlers.start(update,self.context)
        await handlers.start(update,self.context)
        self.assertEqual(await database.get_user_balance(303),10000)
        self.assertIn('LOOT STARS',update.message.reply_text.call_args.args[0])

if __name__=='__main__':unittest.main()
