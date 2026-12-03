import logging
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import ContextTypes
from config import GAME_CHAT_ID
import database

logger = logging.getLogger(__name__)

class NotificationManager:
    def __init__(self):
        self.game_chat_id = GAME_CHAT_ID
    
    async def send_welcome_message(self, context: ContextTypes.DEFAULT_TYPE, user_id: int, username: str, is_new_user: bool = False):
        """Отправляет приветственное сообщение"""
        if is_new_user:
            text = (f"🎉 <b>Добро пожаловать в наше казино!</b>\n\n"
                   f"👋 Привет, @{username}!\n\n"
                   f"🎮 <b>Что вас ждет:</b>\n"
                   f"• 🎲 4 увлекательные игры\n"
                   f"• 🏆 Система достижений\n"
                   f"• 🎁 Ежедневные бонусы\n"
                   f"• 💎 VIP программа\n"
                   f"• 🏅 Рейтинг игроков\n\n"
                   f"🎯 <b>Начните с приветственного бонуса в 100 ⭐!</b>\n\n"
                   f"🎮 <i>Все игры происходят в отдельном чате для максимального погружения!</i>")
        else:
            text = (f"👋 <b>С возвращением, @{username}!</b>\n\n"
                   f"🎮 Готовы к новым приключениям?\n\n"
                   f"💡 <b>Совет дня:</b> Не забудьте забрать ежедневный бонус!")
        
        keyboard = [
            [InlineKeyboardButton("🎁 Получить бонус", callback_data="daily_bonus")],
            [InlineKeyboardButton("🎮 Начать игру", callback_data="play")],
            [InlineKeyboardButton("📊 Моя статистика", callback_data="stats")]
        ]
        reply_markup = InlineKeyboardMarkup(keyboard)
        
        try:
            await context.bot.send_message(
                chat_id=user_id,
                text=text,
                reply_markup=reply_markup,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Ошибка отправки приветственного сообщения: {e}")
    
    async def send_achievement_notification(self, context: ContextTypes.DEFAULT_TYPE, user_id: int, achievements: list):
        """Отправляет уведомление о новых достижениях"""
        if not achievements:
            return
        
        text = "🏆 <b>Новые достижения!</b>\n\n"
        total_reward = 0
        
        for achievement in achievements:
            text += (f"🎉 <b>{achievement['name']}</b>\n"
                    f"📝 {achievement['description']}\n"
                    f"💰 Награда: {achievement['reward']} ⭐\n\n")
            total_reward += achievement['reward']
        
        text += f"🎊 <b>Общая награда: {total_reward} ⭐</b>"
        
        keyboard = [
            [InlineKeyboardButton("🏆 Все достижения", callback_data="achievements")],
            [InlineKeyboardButton("🎮 Играть дальше", callback_data="play")]
        ]
        reply_markup = InlineKeyboardMarkup(keyboard)
        
        try:
            await context.bot.send_message(
                chat_id=user_id,
                text=text,
                reply_markup=reply_markup,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Ошибка отправки уведомления о достижениях: {e}")
    
    async def send_daily_bonus_reminder(self, context: ContextTypes.DEFAULT_TYPE, user_id: int):
        """Отправляет напоминание о ежедневном бонусе"""
        text = ("🎁 <b>Ежедневный бонус готов!</b>\n\n"
               "💰 Получите 50 ⭐ + VIP бонус\n"
               "⏰ Обновляется каждые 24 часа\n\n"
               "🎯 Не упустите возможность пополнить баланс!")
        
        keyboard = [
            [InlineKeyboardButton("🎁 Получить бонус", callback_data="daily_bonus")],
            [InlineKeyboardButton("📊 Моя статистика", callback_data="stats")]
        ]
        reply_markup = InlineKeyboardMarkup(keyboard)
        
        try:
            await context.bot.send_message(
                chat_id=user_id,
                text=text,
                reply_markup=reply_markup,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Ошибка отправки напоминания о бонусе: {e}")
    
    async def send_vip_level_up(self, context: ContextTypes.DEFAULT_TYPE, user_id: int, new_level: int):
        """Отправляет уведомление о повышении VIP уровня"""
        text = (f"👑 <b>Поздравляем с повышением VIP уровня!</b>\n\n"
               f"🏅 Новый уровень: <b>{new_level}</b>\n\n"
               f"🎁 <b>Новые привилегии:</b>\n"
               f"• Увеличенный ежедневный бонус\n"
               f"• Специальные VIP бонусы\n"
               f"• Приоритетная поддержка\n"
               f"• Эксклюзивные достижения")
        
        keyboard = [
            [InlineKeyboardButton("💎 VIP бонусы", callback_data="vip_bonuses")],
            [InlineKeyboardButton("🎁 Получить бонус", callback_data="daily_bonus")]
        ]
        reply_markup = InlineKeyboardMarkup(keyboard)
        
        try:
            await context.bot.send_message(
                chat_id=user_id,
                text=text,
                reply_markup=reply_markup,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Ошибка отправки уведомления о VIP: {e}")
    
    async def send_game_tip(self, context: ContextTypes.DEFAULT_TYPE, user_id: int, game_type: str):
        """Отправляет совет по игре"""
        tips = {
            'dice': ("🎲 <b>Совет по игре в кости:</b>\n\n"
                    "• Шанс выпадения 6: ~16.7%\n"
                    "• Шанс выпадения 5: ~16.7%\n"
                    "• Коэффициент за 6: x3\n"
                    "• Коэффициент за 5: x2\n\n"
                    "💡 <i>Играйте ответственно и не превышайте лимиты!</i>"),
            
            'basketball': ("🏀 <b>Совет по баскетболу:</b>\n\n"
                          "• Шанс попадания: ~33%\n"
                          "• Коэффициент за гол: x2.5\n"
                          "• Возврат ставки за близкое попадание\n\n"
                          "💡 <i>Тренируйте точность!</i>"),
            
            'football': ("⚽ <b>Совет по футболу:</b>\n\n"
                        "• Шанс попадания: ~33%\n"
                        "• Коэффициент за гол: x2.5\n"
                        "• Возврат ставки за близкое попадание\n\n"
                        "💡 <i>Цельтесь в центр ворот!</i>"),
            
            'dart': ("🎰 <b>Совет по слот-машине:</b>\n\n"
                    "• Джекпот (777): ~1.5% - x50\n"
                    "• Три винограда: ~3% - x20\n"
                    "• Три лимона: ~5% - x10\n"
                    "• Три BAR: ~8% - x5\n\n"
                    "💡 <i>Джекпот может выпасть в любой момент!</i>")
        }
        
        text = tips.get(game_type, "🎮 <b>Удачной игры!</b>")
        
        keyboard = [
            [InlineKeyboardButton("📊 Шансы выигрыша", callback_data="win_chances")],
            [InlineKeyboardButton("🎮 Играть", callback_data="play")]
        ]
        reply_markup = InlineKeyboardMarkup(keyboard)
        
        try:
            await context.bot.send_message(
                chat_id=user_id,
                text=text,
                reply_markup=reply_markup,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Ошибка отправки совета: {e}")
    
    async def send_balance_low_warning(self, context: ContextTypes.DEFAULT_TYPE, user_id: int, balance: int):
        """Отправляет предупреждение о низком балансе"""
        text = (f"⚠️ <b>Низкий баланс!</b>\n\n"
               f"💰 Ваш баланс: <b>{balance}</b> ⭐\n\n"
               f"💡 <b>Рекомендации:</b>\n"
               f"• Получите ежедневный бонус\n"
               f"• Пополните баланс\n"
               f"• Играйте в игры с низкими ставками\n\n"
               f"🎁 <i>Не забудьте про бонусы!</i>")
        
        keyboard = [
            [InlineKeyboardButton("🎁 Ежедневный бонус", callback_data="daily_bonus")],
            [InlineKeyboardButton("💳 Пополнить", callback_data="deposit")],
            [InlineKeyboardButton("🎮 Играть", callback_data="play")]
        ]
        reply_markup = InlineKeyboardMarkup(keyboard)
        
        try:
            await context.bot.send_message(
                chat_id=user_id,
                text=text,
                reply_markup=reply_markup,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Ошибка отправки предупреждения о балансе: {e}")

# Создаем глобальный экземпляр менеджера уведомлений
notification_manager = NotificationManager()
