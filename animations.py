import asyncio
import logging
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import ContextTypes

logger = logging.getLogger(__name__)

class AnimationManager:
    def __init__(self):
        pass
    
    async def send_loading_animation(self, context: ContextTypes.DEFAULT_TYPE, chat_id: int, text: str = "🎮 Подготовка к игре..."):
        """Отправляет анимацию загрузки"""
        try:
            # Отправляем анимацию с точками
            message = await context.bot.send_message(
                chat_id=chat_id,
                text=text,
                parse_mode='HTML'
            )
            
            # Анимация точек
            dots = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]
            for i in range(10):
                await context.bot.edit_message_text(
                    chat_id=chat_id,
                    message_id=message.message_id,
                    text=f"{text} {dots[i % len(dots)]}",
                    parse_mode='HTML'
                )
                await asyncio.sleep(0.2)
            
            return message
        except Exception as e:
            logger.error(f"Ошибка отправки анимации загрузки: {e}")
            return None
    
    async def send_countdown(self, context: ContextTypes.DEFAULT_TYPE, chat_id: int, seconds: int = 3):
        """Отправляет обратный отсчет"""
        try:
            countdown_texts = ["🎮 3...", "🎮 2...", "🎮 1...", "🎮 Играем!"]
            
            for i, text in enumerate(countdown_texts):
                if i < seconds:
                    await context.bot.send_message(
                        chat_id=chat_id,
                        text=text,
                        parse_mode='HTML'
                    )
                    await asyncio.sleep(1)
                else:
                    await context.bot.send_message(
                        chat_id=chat_id,
                        text=text,
                        parse_mode='HTML'
                    )
        except Exception as e:
            logger.error(f"Ошибка отправки обратного отсчета: {e}")
    
    async def send_win_celebration(self, context: ContextTypes.DEFAULT_TYPE, chat_id: int, win_amount: int, is_jackpot: bool = False):
        """Отправляет празднование выигрыша"""
        try:
            if is_jackpot:
                celebration_text = (
                    "🎊🎊🎊 <b>ДЖЕКПОТ!</b> 🎊🎊🎊\n\n"
                    "🎉🎉🎉 ПОЗДРАВЛЯЕМ! 🎉🎉🎉\n\n"
                    f"💰 Выигрыш: <b>{win_amount}</b> ⭐\n\n"
                    "🏆 Это исторический момент!\n"
                    "🌟 Удача на вашей стороне!"
                )
            else:
                celebration_text = (
                    "🎉🎉🎉 <b>ПОБЕДА!</b> 🎉🎉🎉\n\n"
                    f"💰 Выигрыш: <b>{win_amount}</b> ⭐\n\n"
                    "🎊 Отличная игра!\n"
                    "🎯 Продолжайте в том же духе!"
                )
            
            # Отправляем празднование с анимацией
            message = await context.bot.send_message(
                chat_id=chat_id,
                text=celebration_text,
                parse_mode='HTML'
            )
            
            # Анимация празднования
            emojis = ["🎊", "🎉", "🏆", "💰", "🌟", "🎯", "🎊", "🎉"]
            for i in range(8):
                await context.bot.edit_message_text(
                    chat_id=chat_id,
                    message_id=message.message_id,
                    text=f"{emojis[i]} {celebration_text} {emojis[i]}",
                    parse_mode='HTML'
                )
                await asyncio.sleep(0.3)
            
            return message
        except Exception as e:
            logger.error(f"Ошибка отправки празднования: {e}")
            return None
    
    async def send_loss_animation(self, context: ContextTypes.DEFAULT_TYPE, chat_id: int, bet_amount: int):
        """Отправляет анимацию проигрыша"""
        try:
            loss_text = (
                "😔 <b>Не повезло...</b>\n\n"
                f"💰 Потеряно: <b>{bet_amount}</b> ⭐\n\n"
                "💪 Не отчаивайтесь!\n"
                "🎯 Удача обязательно улыбнется!\n"
                "🎁 Попробуйте получить бонус"
            )
            
            keyboard = [
                [InlineKeyboardButton("🎁 Получить бонус", callback_data="daily_bonus")],
                [InlineKeyboardButton("🎮 Играть еще", callback_data="play_again")]
            ]
            reply_markup = InlineKeyboardMarkup(keyboard)
            
            await context.bot.send_message(
                chat_id=chat_id,
                text=loss_text,
                reply_markup=reply_markup,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Ошибка отправки анимации проигрыша: {e}")
    
    async def send_achievement_unlock(self, context: ContextTypes.DEFAULT_TYPE, chat_id: int, achievement: dict):
        """Отправляет анимацию разблокировки достижения"""
        try:
            unlock_text = (
                "🏆 <b>НОВОЕ ДОСТИЖЕНИЕ!</b> 🏆\n\n"
                f"🎉 <b>{achievement['name']}</b>\n"
                f"📝 {achievement['description']}\n"
                f"💰 Награда: <b>{achievement['reward']}</b> ⭐\n\n"
                "🌟 Поздравляем с новым достижением!"
            )
            
            # Анимация разблокировки
            message = await context.bot.send_message(
                chat_id=chat_id,
                text=unlock_text,
                parse_mode='HTML'
            )
            
            # Эффект мерцания
            for i in range(6):
                if i % 2 == 0:
                    await context.bot.edit_message_text(
                        chat_id=chat_id,
                        message_id=message.message_id,
                        text=f"✨ {unlock_text} ✨",
                        parse_mode='HTML'
                    )
                else:
                    await context.bot.edit_message_text(
                        chat_id=chat_id,
                        message_id=message.message_id,
                        text=unlock_text,
                        parse_mode='HTML'
                    )
                await asyncio.sleep(0.5)
            
            return message
        except Exception as e:
            logger.error(f"Ошибка отправки анимации достижения: {e}")
            return None
    
    async def send_bonus_claim(self, context: ContextTypes.DEFAULT_TYPE, chat_id: int, bonus_amount: int, bonus_type: str = "ежедневный"):
        """Отправляет анимацию получения бонуса"""
        try:
            bonus_text = (
                f"🎁 <b>БОНУС ПОЛУЧЕН!</b> 🎁\n\n"
                f"💰 Начислено: <b>{bonus_amount}</b> ⭐\n"
                f"🎯 Тип: {bonus_type.capitalize()}\n\n"
                "🎊 Спасибо за активность!\n"
                "🎮 Приятной игры!"
            )
            
            # Анимация получения бонуса
            message = await context.bot.send_message(
                chat_id=chat_id,
                text=bonus_text,
                parse_mode='HTML'
            )
            
            # Анимация с подарками
            gift_emojis = ["🎁", "💰", "⭐", "🎊", "🎁", "💰"]
            for i, emoji in enumerate(gift_emojis):
                await context.bot.edit_message_text(
                    chat_id=chat_id,
                    message_id=message.message_id,
                    text=f"{emoji} {bonus_text} {emoji}",
                    parse_mode='HTML'
                )
                await asyncio.sleep(0.4)
            
            return message
        except Exception as e:
            logger.error(f"Ошибка отправки анимации бонуса: {e}")
            return None
    
    async def send_vip_level_up(self, context: ContextTypes.DEFAULT_TYPE, chat_id: int, new_level: int):
        """Отправляет анимацию повышения VIP уровня"""
        try:
            vip_text = (
                f"👑 <b>VIP УРОВЕНЬ ПОВЫШЕН!</b> 👑\n\n"
                f"🏅 Новый уровень: <b>{new_level}</b>\n\n"
                "🎁 <b>Новые привилегии:</b>\n"
                "• Увеличенный ежедневный бонус\n"
                "• Специальные VIP бонусы\n"
                "• Приоритетная поддержка\n"
                "• Эксклюзивные достижения\n\n"
                "🌟 Поздравляем с новым статусом!"
            )
            
            # Анимация VIP
            message = await context.bot.send_message(
                chat_id=chat_id,
                text=vip_text,
                parse_mode='HTML'
            )
            
            # Анимация с коронами
            crown_emojis = ["👑", "🏅", "💎", "🌟", "👑", "🏅"]
            for i, emoji in enumerate(crown_emojis):
                await context.bot.edit_message_text(
                    chat_id=chat_id,
                    message_id=message.message_id,
                    text=f"{emoji} {vip_text} {emoji}",
                    parse_mode='HTML'
                )
                await asyncio.sleep(0.5)
            
            return message
        except Exception as e:
            logger.error(f"Ошибка отправки анимации VIP: {e}")
            return None
    
    async def send_game_intro(self, context: ContextTypes.DEFAULT_TYPE, chat_id: int, game_type: str, bet_amount: int):
        """Отправляет вступление к игре"""
        try:
            game_emojis = {
                'dice': '🎲',
                'basketball': '🏀',
                'football': '⚽',
                'dart': '🎰'
            }
            
            game_names = {
                'dice': 'Кости',
                'basketball': 'Баскетбол',
                'football': 'Футбол',
                'dart': 'Слот-машина'
            }
            
            emoji = game_emojis.get(game_type, '🎮')
            name = game_names.get(game_type, 'Игра')
            
            intro_text = (
                f"{emoji} <b>ИГРА: {name}</b> {emoji}\n\n"
                f"💰 Ставка: <b>{bet_amount}</b> ⭐\n\n"
                "🎯 Готовы к игре?\n"
                "🎮 Начинаем через 3 секунды..."
            )
            
            message = await context.bot.send_message(
                chat_id=chat_id,
                text=intro_text,
                parse_mode='HTML'
            )
            
            # Обратный отсчет
            for i in range(3, 0, -1):
                await context.bot.edit_message_text(
                    chat_id=chat_id,
                    message_id=message.message_id,
                    text=f"{emoji} <b>ИГРА: {name}</b> {emoji}\n\n"
                         f"💰 Ставка: <b>{bet_amount}</b> ⭐\n\n"
                         f"🎯 Начинаем через {i}...",
                    parse_mode='HTML'
                )
                await asyncio.sleep(1)
            
            return message
        except Exception as e:
            logger.error(f"Ошибка отправки вступления к игре: {e}")
            return None

# Создаем глобальный экземпляр менеджера анимаций
animation_manager = AnimationManager()
