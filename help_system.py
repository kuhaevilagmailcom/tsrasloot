import logging
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import ContextTypes
from config import MIN_BET, MAX_BET, MIN_WITHDRAWAL

logger = logging.getLogger(__name__)

class HelpSystem:
    def __init__(self):
        pass
    
    def get_rules_text(self) -> str:
        """Возвращает текст правил игры"""
        return (
            "<b>📜 Правила Игры и Коэффициенты</b>\n\n"
            f"<b>💰 Ставки:</b> от {MIN_BET} до {MAX_BET} ⭐\n"
            f"<b>📤 Вывод:</b> от {MIN_WITHDRAWAL} ⭐\n\n"
            
            "<b>🎰 Слот-машина:</b>\n"
            "  7️⃣7️⃣7️⃣ (Джекпот): <b>x25</b> 🎊\n"
            "  🍇🍇🍇 (Три винограда): <b>x10</b> 🍇\n"
            "  🍋🍋🍋 (Три лимона): <b>x5</b> 🍋\n"
            "  🅱️🅱️🅱️ (Три BAR): <b>x2</b> 🅱️\n\n"
            
            "<b>🎲 Кости:</b>\n"
            "  Выпало 6: <b>x2</b> 🎯\n"
            "  Выпало 5: <b>x1.5</b> 🎯\n"
            "  Выпало 4: <b>x1</b> (возврат ставки) 🎲\n"
            "  <i>Для выигрыша нужно, чтобы на кубике выпало 4, 5 или 6.</i>\n\n"
            
            "<b>🏀/⚽ Баскетбол/Футбол:</b>\n"
            "  Гол (мяч в воротах/корзине): <b>x1.8</b> 🥅\n"
            "  Попадание в штангу/кольцо: <b>x1</b> (возврат ставки) ⚽\n"
            "  <i><b>Важно:</b> Анимация в Telegram может не всегда точно совпадать с результатом. Бот засчитывает выигрыш или возврат на основе числового значения, которое присылает Telegram (5 - гол, 4 - штанга/кольцо).</i>\n\n"
            
            "<b>🎁 Бонусная система:</b>\n"
            "• Ежедневный бонус: 50 ⭐\n"
            "• Приветственный бонус: 100 ⭐\n"
            "• Достижения: до 500 ⭐\n"
            "• VIP бонусы: увеличенные награды\n\n"
            
            "<b>⚠️ Важно:</b>\n"
            "• Играйте ответственно\n"
            "• Не превышайте лимиты\n"
            "• Все игры происходят в отдельном чате\n"
            "• Поддержка доступна 24/7\n"
            "• Казино работает в плюс для стабильности"
        )
    
    def get_help_text(self) -> str:
        """Возвращает текст справки"""
        return (
            "<b>❓ Справка по боту</b>\n\n"
            
            "<b>🎮 Основные команды:</b>\n"
            "/start - Запуск бота\n"
            "/top - Топ игроков\n"
            "/set_nickname - Установить никнейм\n\n"
            
            "<b>📱 Навигация:</b>\n"
            "• Используйте кнопки для навигации\n"
            "• Все действия выполняются через меню\n"
            "• Нажмите 'Назад' для возврата\n\n"
            
            "<b>💰 Финансы:</b>\n"
            "• Пополнение через Telegram Payments\n"
            "• Вывод средств доступен только после пополнения баланса\n"
            "• Вывод средств через администратора\n"
            f"• Минимальная сумма вывода: {MIN_WITHDRAWAL} ⭐\n\n"
            
            "<b>🎁 Бонусы:</b>\n"
            "• Ежедневный бонус каждые 24 часа\n"
            "• Приветственный бонус для новых игроков\n"
            "• Достижения за активность\n"
            "• VIP программа для постоянных игроков\n\n"
            
            "<b>🏆 Достижения:</b>\n"
            "• Первые шаги (10 игр): 100 ⭐\n"
            "• Опытный игрок (100 игр): 500 ⭐\n"
            "• Первые победы (5 побед): 200 ⭐\n"
            "• Крупный выигрыш (1000+ ⭐): 500 ⭐\n\n"
            
            "<b>📞 Поддержка:</b>\n"
            "• Обращайтесь к администратору\n"
            "• Вопросы по игре и технические проблемы\n"
            "• Помощь с выводом средств"
        )
    
    def get_faq_text(self) -> str:
        """Возвращает текст FAQ"""
        return (
            "<b>❓ Часто задаваемые вопросы</b>\n\n"
            
            "<b>🎮 Как начать играть?</b>\n"
            "1. Нажмите '🎲 Играть'\n"
            "2. Выберите игру\n"
            "3. Введите сумму ставки\n"
            "4. Наблюдайте за результатом в чате\n\n"
            
            "<b>💰 Как пополнить баланс?</b>\n"
            "1. Нажмите '💳 Пополнить'\n"
            "2. Выберите сумму\n"
            "3. Оплатите через Telegram\n"
            "4. Баланс пополнится автоматически\n\n"
            
            "<b>📤 Как вывести средства?</b>\n"
            "1. Нажмите '📤 Вывести'\n"
            "2. Введите сумму (мин. {MIN_WITHDRAWAL} ⭐)\n"
            "3. Ожидайте обработки администратором\n"
            "4. Получите средства в течение 24 часов\n\n"
            
            "<b>🎁 Как получить бонусы?</b>\n"
            "• Ежедневный бонус: каждые 24 часа\n"
            "• Приветственный: автоматически при регистрации\n"
            "• Достижения: за выполнение целей\n"
            "• VIP: за активность и крупные ставки\n\n"
            
            "<b>🏆 Что такое достижения?</b>\n"
            "Достижения - это система наград за активность:\n"
            "• Играйте больше - получайте награды\n"
            "• Выполняйте цели - открывайте новые достижения\n"
            "• Собирайте коллекцию - повышайте статус\n\n"
            
            "<b>⚠️ Что делать при проблемах?</b>\n"
            "• Обратитесь к администратору\n"
            "• Опишите проблему подробно\n"
            "• Укажите ваш ID пользователя\n"
            "• Приложите скриншот, если возможно"
        )
    
    def get_safety_text(self) -> str:
        """Возвращает текст о безопасности"""
        return (
            "<b>🛡️ Безопасность и ответственная игра</b>\n\n"
            
            "<b>🔒 Защита данных:</b>\n"
            "• Все данные защищены\n"
            "• Платежи через Telegram\n"
            "• Безопасное хранение информации\n\n"
            
            "<b>🎯 Ответственная игра:</b>\n"
            "• Играйте только на развлечение\n"
            "• Не превышайте лимиты\n"
            "• Не играйте в ущерб семье\n"
            "• Делайте перерывы\n\n"
            
            "<b>💰 Управление финансами:</b>\n"
            "• Устанавливайте лимиты\n"
            "• Не играйте в долг\n"
            "• Не пытайтесь отыграться\n"
            "• Обращайтесь за помощью при проблемах\n\n"
            
            "<b>⏰ Временные ограничения:</b>\n"
            "• Защита от спама: 3 секунды между играми\n"
            "• Лимит выводов: 3 в день\n"
            "• Ежедневный бонус: раз в 24 часа\n\n"
            
            "<b>🚫 Запрещено:</b>\n"
            "• Использование ботов\n"
            "• Обход ограничений\n"
            "• Мошенничество\n"
            "• Оскорбления других игроков\n\n"
            
            "<b>📞 Помощь:</b>\n"
            "Если у вас проблемы с азартными играми:\n"
            "• Обратитесь к специалистам\n"
            "• Используйте функции самоограничения\n"
            "• Не стесняйтесь просить помощи"
        )
    
    async def send_rules(self, update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        """Отправляет правила игры"""
        query = update.callback_query
        await query.answer()
        
        text = self.get_rules_text()
        
        keyboard = [
            [InlineKeyboardButton("❓ Справка", callback_data="help")],
            [InlineKeyboardButton("🛡️ Безопасность", callback_data="safety")],
            [InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]
        ]
        reply_markup = InlineKeyboardMarkup(keyboard)
        
        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
    
    async def send_help(self, update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        """Отправляет справку"""
        query = update.callback_query
        await query.answer()
        
        text = self.get_help_text()
        
        keyboard = [
            [InlineKeyboardButton("❓ FAQ", callback_data="faq")],
            [InlineKeyboardButton("📜 Правила", callback_data="rules")],
            [InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]
        ]
        reply_markup = InlineKeyboardMarkup(keyboard)
        
        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
    
    async def send_faq(self, update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        """Отправляет FAQ"""
        query = update.callback_query
        await query.answer()
        
        text = self.get_faq_text()
        
        keyboard = [
            [InlineKeyboardButton("❓ Справка", callback_data="help")],
            [InlineKeyboardButton("🛡️ Безопасность", callback_data="safety")],
            [InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]
        ]
        reply_markup = InlineKeyboardMarkup(keyboard)
        
        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
    
    async def send_safety(self, update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        """Отправляет информацию о безопасности"""
        query = update.callback_query
        await query.answer()
        
        text = self.get_safety_text()
        
        keyboard = [
            [InlineKeyboardButton("❓ FAQ", callback_data="faq")],
            [InlineKeyboardButton("📜 Правила", callback_data="rules")],
            [InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]
        ]
        reply_markup = InlineKeyboardMarkup(keyboard)
        
        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')

# Создаем глобальный экземпляр системы помощи
help_system = HelpSystem()
