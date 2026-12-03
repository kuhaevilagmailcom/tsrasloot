import unittest
from unittest.mock import AsyncMock, patch
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, BotCommand
from telegram.error import BadRequest
import bot_icons
import premium_bot

class PremiumIconsTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.old=(bot_icons.ENABLED,bot_icons.DEFAULT_ICON,dict(bot_icons.EMOJI_IDS))
        bot_icons.ENABLED=True
        bot_icons.DEFAULT_ICON='12345'
        bot_icons.EMOJI_IDS={'👤':'22222'}
    def tearDown(self):
        bot_icons.ENABLED,bot_icons.DEFAULT_ICON,mapping=self.old
        bot_icons.EMOJI_IDS.clear();bot_icons.EMOJI_IDS.update(mapping)

    async def test_messages_and_stars(self):
        result=premium_bot.decorate('sendMessage',{'text':'<b>👤 Игрок</b> ⭐ 100 🌟','parse_mode':'HTML'})
        self.assertIn('<tg-emoji emoji-id="22222">👤</tg-emoji>',result['text'])
        self.assertTrue(result['text'].endswith('⭐ 100 🌟'))
        self.assertEqual(premium_bot.decorate('sendDice',{'emoji':'🎲'}),{'emoji':'🎲'})

    async def test_plain_html_escaping_and_existing_custom(self):
        result=premium_bot.decorate('sendMessage',{'text':'A < B & 💰'})
        self.assertIn('A &lt; B &amp;',result['text'])
        original='<a href="https://example.com/🎮">Игра</a><tg-emoji emoji-id="9">🎮</tg-emoji>'
        self.assertEqual(premium_bot.decorate_html(original),original)

    async def test_game_emoji_remain_standard_everywhere(self):
        games='🎲 🎯 🏀 ⚽ 🎳 🎰'
        result=premium_bot.decorate('sendMessage',{'text':games+' ⭐ 👤'})
        self.assertIn(games+' ⭐',result['text'])
        self.assertEqual(result['text'].count('<tg-emoji'),1)
        markup=InlineKeyboardMarkup([[InlineKeyboardButton('🎯 Дартс',callback_data='game',icon_custom_emoji_id='12345')]])
        row=premium_bot.keyboard(markup)['inline_keyboard'][0][0]
        self.assertEqual(row['text'],'🎯 Дартс')
        self.assertNotIn('icon_custom_emoji_id',row)
        bot_icons.ENABLED=False
        self.assertEqual(premium_bot.replace_text(games+' ⭐'),games+' ⭐')

    async def test_old_buttons_and_commands(self):
        original=InlineKeyboardMarkup([[InlineKeyboardButton('🎮 Играть',callback_data='play'),InlineKeyboardButton('100 ⭐',callback_data='x')]])
        result=premium_bot.decorate('sendMessage',{'text':'Меню','reply_markup':original})
        row=result['reply_markup']['inline_keyboard'][0]
        self.assertEqual(row[0]['text'],'Играть')
        self.assertEqual(row[0]['icon_custom_emoji_id'],'12345')
        self.assertEqual(row[1]['text'],'100 ⭐')
        self.assertEqual(original.inline_keyboard[0][0].text,'🎮 Играть')
        commands=premium_bot.decorate('setMyCommands',{'commands':[BotCommand('start','🚀 Начать')]})
        self.assertEqual(commands['commands'][0]['description'],'Начать')

    async def test_definite_rejection_falls_back_once(self):
        bot=premium_bot.PremiumBot('123:offline')
        with patch('telegram.ext.ExtBot._do_post',new_callable=AsyncMock) as send:
            send.side_effect=[BadRequest('CUSTOM_EMOJI_NOT_ALLOWED'),{'ok':True}]
            await bot._do_post('sendMessage',{'text':'👤 Баланс ⭐','chat_id':1})
            self.assertEqual(send.await_count,2)
            payload=send.await_args_list[1].args[1]
            self.assertNotIn('tg-emoji',payload['text'])
            self.assertIn('⭐',payload['text'])

if __name__=='__main__':unittest.main()
