import logging
import asyncio
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import ContextTypes
from config import GAME_CHAT_ID
import database

logger = logging.getLogger(__name__)

class GameChatManager:
    def __init__(self):
        self.game_chat_id = GAME_CHAT_ID
        
    async def send_game_start(self, context: ContextTypes.DEFAULT_TYPE, user_id: int, username: str, game_type: str, bet: int) -> None:
        """Отправляет сообщение о начале игры в игровой чат"""
        if not self.game_chat_id:
            logger.warning("GAME_CHAT_ID не настроен, игра не будет отправлена в чат")
            return
            
        game_names = {
            'dart': '🎰 Слот-машина',
            'dice': '🎲 Кости', 
            'basketball': '🏀 Баскетбол',
            'football': '⚽ Футбол'
        }
        
        game_name = game_names.get(game_type, game_type)
        
        text = f"🎮 <b>Новая игра!</b>\n\n👤 Игрок: @{username}\n🎯 Игра: {game_name}\n💰 Ставка: {bet} ⭐"
        
        try:
            await context.bot.send_message(
                chat_id=self.game_chat_id,
                text=text,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Ошибка отправки в игровой чат: {e}")
    
    async def send_game_result(self, context: ContextTypes.DEFAULT_TYPE, user_id: int, username: str, 
                              game_type: str, bet: int, win_amount: int, result_text: str, dice_value: int) -> None:
        """Отправляет результат игры в игровой чат"""
        if not self.game_chat_id:
            return
            
        game_emoji = {"dice": "🎲", "basketball": "🏀", "football": "⚽", "dart": "🎰"}[game_type]
        
        # Создаем эмодзи для результата
        result_emoji = "🎉" if win_amount > 0 else "😔"
        
        text = (f"{result_emoji} <b>Результат игры</b>\n\n"
                f"👤 Игрок: @{username}\n"
                f"🎯 Игра: {game_emoji}\n"
                f"💰 Ставка: {bet} ⭐\n"
                f"🎲 Результат: {dice_value}\n"
                f"🏆 {result_text}\n"
                f"💸 Выигрыш: {win_amount} ⭐")
        
        try:
            await context.bot.send_message(
                chat_id=self.game_chat_id,
                text=text,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Ошибка отправки результата в игровой чат: {e}")
    
    async def send_jackpot_announcement(self, context: ContextTypes.DEFAULT_TYPE, user_id: int, username: str, bet: int, win_amount: int) -> None:
        """Отправляет специальное объявление о джекпоте"""
        if not self.game_chat_id:
            return
            
        text = (f"🎊 <b>ДЖЕКПОТ!</b> 🎊\n\n"
                f"👑 Победитель: @{username}\n"
                f"💰 Ставка: {bet} ⭐\n"
                f"🏆 Выигрыш: {win_amount} ⭐\n\n"
                f"🎉 Поздравляем с крупным выигрышем!")
        
        try:
            await context.bot.send_message(
                chat_id=self.game_chat_id,
                text=text,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Ошибка отправки джекпота в игровой чат: {e}")
    
    async def send_big_win_announcement(self, context: ContextTypes.DEFAULT_TYPE, user_id: int, username: str, bet: int, win_amount: int) -> None:
        """Отправляет объявление о крупном выигрыше"""
        if not self.game_chat_id:
            return
            
        text = (f"🎉 <b>Крупный выигрыш!</b> 🎉\n\n"
                f"👤 Игрок: @{username}\n"
                f"💰 Ставка: {bet} ⭐\n"
                f"🏆 Выигрыш: {win_amount} ⭐")
        
        try:
            await context.bot.send_message(
                chat_id=self.game_chat_id,
                text=text,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Ошибка отправки крупного выигрыша в игровой чат: {e}")
    
    async def send_duel_start(self, context: ContextTypes.DEFAULT_TYPE, duel: dict) -> None:
        """Отправляет сообщение о начале дуэли в игровой чат"""
        if not self.game_chat_id:
            logger.warning("GAME_CHAT_ID не настроен, дуэль не будет отправлена в чат")
            return
            
        text = (f"⚔️ <b>Дуэль началась!</b>\n\n"
                f"👤 Вызывающий: @{duel['challenger_username']}\n"
                f"⚔️ Противник: @{duel['opponent_username']}\n"
                f"💰 Ставка: {duel['bet_amount']} ⭐\n"
                f"🎯 Игра: Камень-ножницы-бумага\n\n"
                f"<i>Ожидаем выборов игроков...</i>")
        
        try:
            await context.bot.send_message(
                chat_id=self.game_chat_id,
                text=text,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Ошибка отправки дуэли в игровой чат: {e}")
    
    async def send_duel_result(self, context: ContextTypes.DEFAULT_TYPE, duel: dict, 
                              challenger_choice: str, opponent_choice: str, result_text: str) -> None:
        """Отправляет результат дуэли в игровой чат"""
        if not self.game_chat_id:
            return
            
        total_pot = duel['bet_amount'] * 2
        commission = int(total_pot * 0.2)
        winner_amount = total_pot - commission
        
        text = (f"⚔️ <b>Дуэль завершена!</b>\n\n"
                f"👤 @{duel['challenger_username']}: {challenger_choice}\n"
                f"⚔️ @{duel['opponent_username']}: {opponent_choice}\n\n"
                f"🏆 {result_text}\n")
        
        if "Победитель" in result_text:
            text += f"💰 Выигрыш: {winner_amount} ⭐ (комиссия: {commission} ⭐)"
        else:
            text += f"🤝 Ставки возвращены каждому игроку"
        
        try:
            await context.bot.send_message(
                chat_id=self.game_chat_id,
                text=text,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Ошибка отправки результата дуэли в игровой чат: {e}")

# Создаем глобальный экземпляр менеджера
game_chat_manager = GameChatManager()
