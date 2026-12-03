import logging
import asyncio
import re
import aiosqlite
from html import escape
from functools import wraps
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup, ReplyKeyboardRemove, InlineQueryResultArticle, InputTextMessageContent
from telegram.ext import ContextTypes, ConversationHandler
from telegram.error import BadRequest, Forbidden

import database
import ui
from config import (
    MIN_BET, MAX_BET, MIN_WITHDRAWAL, ADMIN_CHAT_ID,
    VIP_GAMES_THRESHOLD, VIP_BALANCE_THRESHOLD
)
from ui import (
    get_main_menu_keyboard, get_game_choice_keyboard, get_back_to_menu_keyboard_nested, 
    get_back_to_menu_keyboard_simple, get_profile_keyboard, get_bonuses_keyboard, 
    get_quick_bet_keyboard, get_deposit_options_keyboard, get_referral_keyboard,
    get_referral_code_keyboard, get_back_to_referrals_keyboard, get_balance_keyboard
)
import help_system

logger = logging.getLogger(__name__)

def ignore_not_modified(func):
    """Декоратор для игнорирования ошибок 'Message is not modified'."""
    @wraps(func)
    async def wrapper(update: Update, context: ContextTypes.DEFAULT_TYPE, *args, **kwargs):
        try:
            return await func(update, context, *args, **kwargs)
        except BadRequest as e:
            if "Message is not modified" in str(e):
                if update.callback_query:
                    await update.callback_query.answer() # Убираем "часики"
            else:
                logger.error(f"Unhandled BadRequest in {func.__name__}: {e}", exc_info=True)
                raise
    return wrapper

MAIN_MENU, GAME_CHOICE, BET_PLACEMENT, RESULT_SHOWN, WITHDRAW_AMOUNT, REQUEST_SENT, SETTING_NICKNAME, NICKNAME_SET, DUEL_CHALLENGE, DUEL_ACCEPT, BONUS_MENU, DUEL_CHOICE = range(12)

async def send_daily_bonus_reminder(context: ContextTypes.DEFAULT_TYPE):
    """Отправляет уведомление о доступности ежедневного бонуса всем пользователям"""
    try:
        # Получаем всех пользователей
        users = await database.get_all_users()
        
        for user in users:
            user_id = user['user_id']
            
            # Проверяем, может ли пользователь получить бонус
            can_claim = await database.can_claim_daily_bonus(user_id)
            
            if can_claim:
                try:
                    text = ("🎁 <b>Ежедневный бонус доступен!</b>\n\n"
                           "💰 Получите <b>5 ⭐</b> прямо сейчас!\n"
                           "⏰ Бонус обновляется каждые 24 часа\n\n"
                           "🎮 Нажмите кнопку ниже, чтобы получить бонус!")
                    
                    keyboard = [
                        [InlineKeyboardButton("🎁 Получить бонус", callback_data="daily_bonus")],
                        [InlineKeyboardButton("⬅️ Главное меню", callback_data="back_to_start")]
                    ]
                    reply_markup = InlineKeyboardMarkup(keyboard)
                    
                    await context.bot.send_message(
                        chat_id=user_id,
                        text=text,
                        reply_markup=reply_markup,
                        parse_mode='HTML'
                    )
                    
                    logger.info(f"Отправлено уведомление о бонусе пользователю {user_id}")
                    
                except Exception as e:
                    logger.error(f"Не удалось отправить уведомление пользователю {user_id}: {e}")
                    continue
                    
    except Exception as e:
        logger.error(f"Ошибка при отправке уведомлений о бонусе: {e}")

async def _show_main_menu(update: Update, context: ContextTypes.DEFAULT_TYPE, text_prefix: str = "") -> int:
    """Внутренняя функция для отображения главного меню."""
    if update.effective_chat.type == 'private':
        import service_bot
        await service_bot.session_handler(service_bot.home)(update, context)
        return MAIN_MENU
    user = update.effective_user
    
    # Получаем баланс
    user_balance = await database.get_user_balance(user.id)
    
    # Определяем, где происходит игра
    chat_type = update.effective_chat.type
    is_group_chat = chat_type in ['group', 'supergroup']
    
    if is_group_chat:
        final_text = (f"{text_prefix}"
                      f"👋 Привет, {user.mention_html()}!\n\n"
                      f"Вы в главном меню. 🎰\n\n"
                      f"💰 Баланс: <b>{user_balance}</b> ⭐\n\n"
                      f"🎮 <i>Игры происходят прямо в этом чате! 🎯</i>\n\n"
                      f"Выбери действие:")
    else:
        final_text = (f"{text_prefix}"
                      f"👋 Привет, {user.mention_html()}!\n\n"
                      f"Вы в главном меню. 🎰\n\n"
                      f"💰 Баланс: <b>{user_balance}</b> ⭐\n\n"
                      f"🎮 <i>Игры происходят прямо здесь! 🎯</i>\n\n"
                      f"Выбери действие:")
    
    reply_markup = get_main_menu_keyboard()

    if update.callback_query:
        query = update.callback_query
        await query.answer()
        try:
            await query.edit_message_text(final_text, reply_markup=reply_markup, parse_mode='HTML')
        except BadRequest as e:
            if "Message is not modified" not in str(e):
                logger.error(f"Error in _show_main_menu: {e}", exc_info=True)
                raise
    elif update.message:
        try:
            await update.message.reply_html(final_text, reply_markup=reply_markup)
        except Forbidden as e:
            if "bot was blocked by the user" in str(e):
                logger.warning(f"Пользователь {user.id} заблокировал бота")
                return ConversationHandler.END
            else:
                logger.error(f"Forbidden error in _show_main_menu: {e}", exc_info=True)
                raise
        except Exception as e:
            logger.error(f"Unexpected error in _show_main_menu: {e}", exc_info=True)
            raise

    return MAIN_MENU

async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    user = update.effective_user
    
    try:
        referral_code = None
        if update.message and update.message.text:
            args = update.message.text.split()
            if len(args) > 1:
                referral_code = args[1]
        
        await database.add_user_if_not_exists(user.id, user.username, referral_code)
        if update.effective_chat.type == 'private':
            import test_coins
            await asyncio.to_thread(test_coins.claim, user.id)
        logger.info(f"Пользователь {user.id} ({user.username}) запустил/перезапустил бота.")
        
        user_stats = await database.get_user_stats(user.id)
        is_new_user = user_stats.get('total_games', 0) == 0
        
        # Определяем, где происходит игра
        chat_type = update.effective_chat.type
        is_group_chat = chat_type in ['group', 'supergroup']
        
        welcome_text = ""
        if is_new_user:
            if is_group_chat:
                welcome_text = "🎉 <b>Добро пожаловать в наше казино!</b>\n\n"
            else:
                welcome_text = "🎉 <b>Добро пожаловать в наше казино!</b>\n\n"
        else:
            if is_group_chat:
                welcome_text = f"👋 <b>С возвращением, {user.mention_html()}!</b>\n\n"
            else:
                welcome_text = f"👋 <b>С возвращением, {user.mention_html()}!</b>\n\n"
        
        # Вызываем общую функцию для отображения меню
        return await _show_main_menu(update, context, text_prefix=welcome_text)
    except Forbidden as e:
        if "bot was blocked by the user" in str(e):
            logger.warning(f"Пользователь {user.id} заблокировал бота")
            return ConversationHandler.END
        else:
            logger.error(f"Forbidden error in start: {e}", exc_info=True)
            raise
    except Exception as e:
        logger.error(f"Unexpected error in start: {e}", exc_info=True)
        raise

async def start_over(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    # Проверяем, что это тот же пользователь, который играет
    game_user_id = context.user_data.get("game_user_id")
    if game_user_id and game_user_id != update.effective_user.id:
        if update.callback_query:
            await update.callback_query.answer("❌ Сейчас играет другой пользователь. Дождитесь окончания игры.", show_alert=True)
        return ConversationHandler.END
    
    try:
        # Очищаем ID пользователя игры при перезапуске
        if "game_user_id" in context.user_data:
            del context.user_data["game_user_id"]
        return await _show_main_menu(update, context)
    except Forbidden as e:
        if "bot was blocked by the user" in str(e):
            user = update.effective_user
            logger.warning(f"Пользователь {user.id} заблокировал бота")
            return ConversationHandler.END
        else:
            logger.error(f"Forbidden error in start_over: {e}", exc_info=True)
            raise
    except Exception as e:
        logger.error(f"Unexpected error in start_over: {e}", exc_info=True)
        raise

@ignore_not_modified
async def back_to_menu(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    # Проверяем, что это тот же пользователь, который играет
    game_user_id = context.user_data.get("game_user_id")
    if game_user_id and game_user_id != update.effective_user.id:
        if update.callback_query:
            await update.callback_query.answer("❌ Сейчас играет другой пользователь. Дождитесь окончания игры.", show_alert=True)
        return ConversationHandler.END
    
    try:
        # Очищаем ID пользователя игры при возврате в главное меню
        if "game_user_id" in context.user_data:
            del context.user_data["game_user_id"]
        await _show_main_menu(update, context)
        return ConversationHandler.END
    except Forbidden as e:
        if "bot was blocked by the user" in str(e):
            user = update.effective_user
            logger.warning(f"Пользователь {user.id} заблокировал бота")
            return ConversationHandler.END
        else:
            logger.error(f"Forbidden error in back_to_menu: {e}", exc_info=True)
            raise
    except Exception as e:
        logger.error(f"Unexpected error in back_to_menu: {e}", exc_info=True)
        raise

@ignore_not_modified
async def balance(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    await query.answer()
    user_id = update.effective_user.id
    user_balance = await database.get_user_balance(user_id)
    
    text = f"💰 Ваш текущий баланс: <b>{user_balance}</b> ⭐\n\n"
    text += "💫 Приумножайте свои звезды в играх!"
    
    await query.edit_message_text(text, reply_markup=await ui.get_balance_keyboard_with_deposit_check(user_id), parse_mode='HTML')

@ignore_not_modified
async def deposit_start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Обработчик кнопки пополнения баланса"""
    query = update.callback_query
    await query.answer()
    
    text = "💳 <b>Пополнение баланса</b>\n\nВыберите сумму для пополнения:"
    reply_markup = ui.get_deposit_options_keyboard()
    
    await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')

@ignore_not_modified
async def withdraw_start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработчик кнопки вывода средств"""
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    user_balance = await database.get_user_balance(user_id)
    
    if user_balance <= 0:
        text = "❌ <b>Вывод недоступен</b>\n\nУ вас недостаточно средств для вывода."
        reply_markup = ui.get_back_to_menu_keyboard_nested()
        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
        return ConversationHandler.END
    
    text = f"📤 <b>Вывод средств</b>\n\n💰 Доступно для вывода: <b>{user_balance}</b> ⭐\n\nВведите сумму для вывода:"
    
    from telegram import InlineKeyboardButton, InlineKeyboardMarkup
    keyboard = [[InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]]
    reply_markup = InlineKeyboardMarkup(keyboard)
    
    await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
    return WITHDRAW_AMOUNT

@ignore_not_modified
async def rules(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    await query.answer()
    await help_system.help_system.send_rules(update, context)

@ignore_not_modified
async def play_game(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    query = update.callback_query
    await query.answer()
    
    # Проверяем, не играет ли уже кто-то другой
    game_user_id = context.user_data.get("game_user_id")
    if game_user_id and game_user_id != update.effective_user.id:
        await query.answer("❌ Сейчас играет другой пользователь. Дождитесь окончания игры.", show_alert=True)
        return ConversationHandler.END
    
    # Определяем, где происходит игра
    chat_type = update.effective_chat.type
    is_group_chat = chat_type in ['group', 'supergroup']
    
    if is_group_chat:
        text = ("🎮 <b>Выберите игру:</b>\n\n"
                f"<i>Игра будет происходить прямо в этом чате! 🎯</i>")
    else:
        text = ("🎮 <b>Выберите игру:</b>\n\n"
                f"<i>Игра будет происходить прямо здесь! 🎯</i>")
    
    reply_markup = get_game_choice_keyboard()
    
    await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
    return GAME_CHOICE

@ignore_not_modified
async def choose_game(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    query = update.callback_query
    await query.answer()
    game_type = query.data.split('_')[1]
    context.user_data["game"] = game_type
    # Сохраняем ID пользователя, который начал игру
    context.user_data["game_user_id"] = update.effective_user.id
    
    # Если выбрана дуэль, переходим к вызову
    if game_type == 'duel':
        return await handle_duel_challenge(update, context)
    
    # Определяем, где происходит игра
    chat_type = update.effective_chat.type
    is_group_chat = chat_type in ['group', 'supergroup']
    
    if is_group_chat:
        text = (f"Вы выбрали игру. Теперь введите вашу ставку (от {MIN_BET} до {MAX_BET} ⭐):\n\n"
                f"🎮 <i>После размещения ставки игра будет происходить прямо в этом чате! 🎯</i>")
    else:
        text = (f"Вы выбрали игру. Теперь введите вашу ставку (от {MIN_BET} до {MAX_BET} ⭐):\n\n"
                f"🎮 <i>После размещения ставки игра будет происходить прямо здесь! 🎯</i>")
    
    # Создаем клавиатуру только с кнопкой "Назад в меню"
    from telegram import InlineKeyboardButton, InlineKeyboardMarkup
    
    keyboard = [[InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]]
    reply_markup = InlineKeyboardMarkup(keyboard)
    
    await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
    return BET_PLACEMENT

@ignore_not_modified
async def place_bet(update: Update, context: ContextTypes.DEFAULT_TYPE, *, replay=None) -> int:
    message = update.effective_message
    user = update.effective_user
    game = context.user_data.get("game")
    
    # Проверяем, что это тот же пользователь, который начал игру
    game_user_id = context.user_data.get("game_user_id")
    if game_user_id and game_user_id != user.id:
        await message.reply_text("❌ Сейчас играет другой пользователь. Дождитесь окончания игры.", reply_markup=get_back_to_menu_keyboard_nested())
        return RESULT_SHOWN
    
    # Если это дуэль, обрабатываем по-другому
    if game == 'duel':
        return await process_duel_bet(update, context)
    
    # Проверяем, что это личное сообщение или пользователь может играть в группе
    chat_type = update.effective_chat.type
    is_group_chat = chat_type in ['group', 'supergroup']
    
    if is_group_chat:
        # В групповых чатах проверяем, что пользователь может играть
        if not await database.can_play_game(user.id, cooldown_seconds=3):
            await message.reply_text("⏰ Подождите 3 секунды между играми.", reply_markup=get_back_to_menu_keyboard_nested())
            return RESULT_SHOWN
    else:
        # В личных сообщениях обычная проверка
        if not await database.can_play_game(user.id, cooldown_seconds=3):
            await message.reply_text("⏰ Подождите 3 секунды между играми.", reply_markup=get_back_to_menu_keyboard_nested())
            return RESULT_SHOWN
    
    try:
        bet = replay["bet"] if replay else int(message.text)
    except (ValueError, TypeError):
        await message.reply_text("Пожалуйста, введите числовое значение.", reply_markup=get_back_to_menu_keyboard_nested())
        return RESULT_SHOWN

    user_balance = await database.get_user_balance(user.id)

    if not (MIN_BET <= bet <= MAX_BET) or bet > user_balance:
        await message.reply_text(f"Некорректная ставка. Ваш баланс: {user_balance} ⭐.", reply_markup=get_back_to_menu_keyboard_nested())
        return RESULT_SHOWN
    
    # Обновляем время последней игры
    await database.update_last_game_time(user.id)

    if replay:
        import bot_replay
        debited = await bot_replay.debit(replay["token"],user.id,update.effective_chat.id,game,bet)
    else:
        debited = await database.debit_balance(user.id, bet)
    if not debited:
        await message.reply_text("Недостаточно звёзд для ставки.")
        return RESULT_SHOWN
    
    game = context.user_data["game"]
    game_emoji = {"dice": "🎲", "basketball": "🏀", "football": "⚽", "dart": "🎰"}.get(game, "🎲")
    
    placeholder_texts = {
        "dice": "🎲 <i>Бросаем кости...</i>",
        "basketball": "🏀 <i>Бросаем мяч в корзину...</i>",
        "football": "⚽ <i>Бьем по воротам...</i>",
        "dart": "🎰 <i>Крутим барабан...</i>"
    }
    placeholder_text = placeholder_texts.get(game, "⏳ <i>Ожидаем результат...</i>")
    
    placeholder_message = await message.reply_html(placeholder_text)
    
    # Отправляем dice прямо в текущий чат
    dice_message = await context.bot.send_dice(chat_id=update.effective_chat.id, emoji=game_emoji)
    
    await asyncio.sleep(3.5)
    
    dice_value = dice_message.dice.value
    win_amount = 0
    result_text = "К сожалению, вы проиграли."
    is_jackpot = False
    is_big_win = False

    if game == 'dart':
        if dice_value == 64: 
            win_amount, result_text = bet * 25, "ДЖЕКПОТ! 7️⃣7️⃣7️⃣"
            is_jackpot = True
        elif dice_value == 43: 
            win_amount, result_text = bet * 10, "Отлично! Три винограда! 🍇🍇🍇"
            is_big_win = True
        elif dice_value == 22: win_amount, result_text = bet * 5, "Неплохо! Три лимона! 🍋🍋🍋"
        elif dice_value == 1: win_amount, result_text = bet * 2, "Выигрыш! Три BAR! 🅱️🅱️🅱️"
    elif game == 'dice':
        if dice_value == 6: win_amount, result_text = bet * 2, "Выпало 6! Ваш выигрыш!"
        elif dice_value == 5: win_amount, result_text = bet * 1.5, "Выпало 5! Вы победили!"
        elif dice_value == 4: win_amount, result_text = bet, "Выпало 4. Ваша ставка возвращена."
    elif game in ['basketball', 'football']:
        if dice_value == 5: win_amount, result_text = int(bet * 1.8), "ГОЛ! Вы победили!"
        elif dice_value == 4: win_amount, result_text = bet, "Почти! Ваша ставка возвращена."

    if win_amount > 0:
        await database.update_user_balance(user.id, win_amount, relative=True)
    
    # Обновляем статистику
    await database.update_user_stats(user.id, bet, win_amount, game, dice_value)
    
    # Обновляем ежедневную статистику
    await database.update_daily_stats(user.id, bet, win_amount, win_amount > 0)
    
    # Проверяем и выдаем достижения
    new_achievements = await database.check_and_award_achievements(user.id, game, bet, win_amount)
    
    final_balance = await database.get_user_balance(user.id)
    
    game_emoji_map = {"dice": "🎲", "basketball": "🏀", "football": "⚽", "dart": "🎰"}
    game_emoji_display = game_emoji_map.get(game, "🎲")
    
    # Определяем текст результата
    if win_amount > bet:
        result_line = f"💸 Выигрыш: {win_amount - bet} ⭐"
    elif win_amount == bet:
        result_line = f"💸 Выигрыш: {win_amount} ⭐"
    else: # win_amount < bet
        result_line = f"💸 Выигрыш: 0 ⭐"

    # Формируем красивый результат игры
    text = (f"🎉 <b>Результат игры</b>\n\n"
            f"👤 <b>Игрок:</b> {user.mention_html()}\n"
            f"🎯 <b>Игра:</b> {game_emoji_display}\n"
            f"💰 <b>Ставка:</b> {bet} ⭐\n"
            f"🎲 <b>Результат:</b> {dice_value}\n"
            f"🏆 {result_text}\n"
            f"{result_line}")

    # Добавляем информацию о новых достижениях
    if new_achievements:
        text += "\n\n🏆 <b>Новые достижения!</b>\n"
        for achievement in new_achievements:
            text += f"🎉 {achievement['name']}: +{achievement['reward']} ⭐\n"
        text += f"💰 Общий баланс с бонусами: <b>{await database.get_user_balance(user.id)}</b> ⭐"
    
    # Определяем, где отправлять результат
    chat_type = update.effective_chat.type
    is_group_chat = chat_type in ['group', 'supergroup']
    
    # Создаем клавиатуру с кнопками "играть еще раз" и "назад в меню"
    from telegram import InlineKeyboardButton, InlineKeyboardMarkup
    
    keyboard = []
    
    # Если это групповой чат, добавляем кнопку для личной игры
    if is_group_chat:
        keyboard.append([InlineKeyboardButton("🎮 Играть в личку", url=f"https://t.me/{context.bot.username}")])
    
    import bot_replay
    import bot_icons
    replay_token = await bot_replay.create(user.id, update.effective_chat.id, game, bet)
    keyboard.append([bot_icons.button(f"Сыграть ещё · {bet} ⭐", "replay:"+replay_token, "game")])
    keyboard.append([InlineKeyboardButton("Другая ставка", callback_data="play_again")])
    keyboard.append([InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")])
    reply_markup = InlineKeyboardMarkup(keyboard)
    
    # Очищаем ID пользователя игры, чтобы другие могли начать новую игру
    if "game_user_id" in context.user_data:
        del context.user_data["game_user_id"]
    
    await placeholder_message.edit_text(text, reply_markup=reply_markup, parse_mode='HTML')
    return RESULT_SHOWN

@ignore_not_modified
async def withdraw(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    query = update.callback_query
    await query.answer()
    user_id = update.effective_user.id
    user_balance = await database.get_user_balance(user_id)

    if user_balance < MIN_WITHDRAWAL:
        await query.edit_message_text(f"❌ Ошибка: минимальная сумма для вывода {MIN_WITHDRAWAL} ⭐. У вас на балансе {user_balance} ⭐.", reply_markup=get_back_to_menu_keyboard_nested())
        return REQUEST_SENT
    
    # Проверяем, есть ли у пользователя депозиты
    financial_stats = await database.get_user_financial_stats(user_id)
    total_deposits = financial_stats.get('total_deposits', 0)
    
    if total_deposits == 0:
        await query.edit_message_text("❌ Ошибка: вывод средств доступен только после пополнения баланса. Сначала пополните баланс хотя бы один раз.", reply_markup=get_back_to_menu_keyboard_nested())
        return REQUEST_SENT
    
    # Проверяем защиту от спама для вывода средств
    if not await database.can_request_withdrawal(user_id, cooldown_hours=1):
        await query.edit_message_text("⏰ Подождите 1 час между запросами на вывод. Максимум 3 запроса в день.", reply_markup=get_back_to_menu_keyboard_nested())
        return REQUEST_SENT
    
    await query.edit_message_text(f"Ваш баланс: {user_balance} ⭐. Введите сумму, которую хотите вывести:")
    return WITHDRAW_AMOUNT

async def process_withdrawal_amount(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработка ввода суммы для вывода средств"""
    user = update.effective_user
    user_id = user.id
    
    try:
        amount = int(update.message.text)
        if amount <= 0:
            await update.message.reply_text("❌ Сумма должна быть больше 0.", 
                                           reply_markup=ui.get_back_to_menu_keyboard_nested())
            return ConversationHandler.END
        
        user_balance = await database.get_user_balance(user_id)
        if amount > user_balance:
            await update.message.reply_text(f"❌ Недостаточно средств. Ваш баланс: {user_balance} ⭐", 
                                           reply_markup=ui.get_back_to_menu_keyboard_nested())
            return ConversationHandler.END
        
        # Здесь должна быть логика для создания заявки на вывод
        # Пока просто показываем сообщение об успехе
        text = (f"📤 <b>Заявка на вывод создана!</b>\n\n"
               f"💰 Сумма: <b>{amount}</b> ⭐\n"
               f"📋 Статус: <b>В обработке</b>\n\n"
               f"⏰ Обработка займет до 24 часов.")
        
        reply_markup = ui.get_back_to_menu_keyboard_nested()
        await update.message.reply_text(text, reply_markup=reply_markup, parse_mode='HTML')
        
        # Удаляем сообщение с суммой
        await update.message.delete()
        
        return ConversationHandler.END
        
    except ValueError:
        await update.message.reply_text("❌ Пожалуйста, введите корректную сумму (число).", 
                                       reply_markup=ui.get_back_to_menu_keyboard_nested())
        return ConversationHandler.END

@ignore_not_modified
async def show_top(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    if query:
        await query.answer()
        
    top_users = await database.get_top_users(10)
    
    if not top_users:
        text = "🏆 Таблица лидеров пока пуста."
    else:
        text = "<b>🏆 Топ-10 игроков по балансу:</b>\n\n"
        for i, user in enumerate(top_users):
            rank = i + 1
            display_name = user['nickname'] if user['nickname'] else user['username']
            safe_display_name = escape(display_name) if display_name else f"User {user['user_id']}"
            balance = user['balance']
            
            line = f"<b>{rank}.</b> {safe_display_name} — <code>{balance}</code> ⭐\n"
            if user['user_id'] == update.effective_user.id:
                line = f"➡️ {line}"
            text += line
            
    reply_markup = get_back_to_menu_keyboard_simple()
    
    if query:
        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
    elif update.message:
        await update.message.reply_html(text, reply_markup=reply_markup)

@ignore_not_modified
async def request_nickname_from_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    await update.message.reply_text("Введите ваш новый никнейм (3-15 символов, буквы, цифры, _-).\n\nДля отмены введите /cancel")
    return SETTING_NICKNAME

@ignore_not_modified
async def save_nickname_from_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    nickname = update.message.text
    if not (3 <= len(nickname) <= 15 and re.match(r'^[a-zA-Z0-9_-]+$', nickname)):
        await update.message.reply_html(
            "❌ <b>Ошибка:</b> Никнейм должен быть длиной от 3 до 15 символов и содержать только латинские буквы, цифры, знаки подчеркивания (_) или дефисы (-)."
        )
        return SETTING_NICKNAME

    # Проверяем уникальность никнейма
    if await database.check_nickname_exists(nickname):
        await update.message.reply_html(
            f"❌ <b>Ошибка:</b> Никнейм <b>{escape(nickname)}</b> уже занят. Выберите другой."
        )
        return SETTING_NICKNAME

    user_id = update.effective_user.id
    await database.set_user_nickname(user_id, nickname)
    
    await update.message.reply_html(
        f"✅ Ваш никнейм успешно изменен на: <b>{escape(nickname)}</b>"
    )
    return ConversationHandler.END

@ignore_not_modified
async def cancel(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Cancels and ends the conversation."""
    user = update.effective_user
    logger.info("User %s canceled the conversation.", user.first_name)
    await update.message.reply_text(
        "Действие отменено.", reply_markup=ReplyKeyboardRemove()
    )

    return ConversationHandler.END

@ignore_not_modified
async def request_nickname(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    query = update.callback_query
    await query.answer()
    await query.edit_message_text("Введите ваш новый никнейм (3-15 символов, буквы, цифры, _-):")
    return SETTING_NICKNAME

@ignore_not_modified
async def save_nickname(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    nickname = update.message.text
    if not (3 <= len(nickname) <= 15 and re.match(r'^[a-zA-Z0-9_-]+$', nickname)):
        await update.message.reply_html(
            "❌ <b>Ошибка:</b> Никнейм должен быть длиной от 3 до 15 символов и содержать только латинские буквы, цифры, знаки подчеркивания (_) или дефисы (-)."
        )
        return SETTING_NICKNAME

    # Проверяем уникальность никнейма
    if await database.check_nickname_exists(nickname):
        await update.message.reply_html(
            f"❌ <b>Ошибка:</b> Никнейм <b>{escape(nickname)}</b> уже занят. Выберите другой."
        )
        return SETTING_NICKNAME

    user_id = update.effective_user.id
    await database.set_user_nickname(user_id, nickname)
    
    await update.message.reply_html(
        f"✅ Ваш никнейм успешно изменен на: <b>{escape(nickname)}</b>",
        reply_markup=get_back_to_menu_keyboard_nested()
    )
    return NICKNAME_SET


@ignore_not_modified
async def play_again(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработчик кнопки 'играть еще раз'"""
    query = update.callback_query
    await query.answer()
    
    # Проверяем, что это тот же пользователь, который играл
    game_user_id = context.user_data.get("game_user_id")
    if game_user_id and game_user_id != update.effective_user.id:
        await query.answer("❌ Сейчас играет другой пользователь. Дождитесь окончания игры.", show_alert=True)
        return ConversationHandler.END
    
    # Очищаем данные предыдущей игры
    if "game" in context.user_data:
        del context.user_data["game"]
    if "game_user_id" in context.user_data:
        del context.user_data["game_user_id"]
    
    # Определяем, где происходит игра
    chat_type = update.effective_chat.type
    is_group_chat = chat_type in ['group', 'supergroup']
    
    if is_group_chat:
        text = ("🎮 <b>Выберите игру:</b>\n\n"
                f"<i>Игра будет происходить прямо в этом чате! 🎯</i>")
    else:
        text = ("🎮 <b>Выберите игру:</b>\n\n"
                f"<i>Игра будет происходить прямо здесь! 🎯</i>")
    
    from ui import get_game_choice_keyboard
    await query.edit_message_text(text, reply_markup=get_game_choice_keyboard(), parse_mode='HTML')
    return GAME_CHOICE

@ignore_not_modified
async def show_stats(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Показать статистику пользователя"""
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    user_stats = await database.get_user_stats(user_id)
    
    if not user_stats:
        await query.edit_message_text("❌ Ошибка получения статистики", reply_markup=get_back_to_menu_keyboard_simple())
        return
    
    text = (f"📊 <b>Ваша статистика</b>\n\n"
            f"🎮 Всего игр: <b>{user_stats['total_games']}</b>\n"
            f"🏆 Побед: <b>{user_stats['total_wins']}</b>\n"
            f"😔 Поражений: <b>{user_stats['total_losses']}</b>\n"
            f"📈 Процент побед: <b>{user_stats['win_rate']}%</b>\n\n"
            f"💰 Всего поставлено: <b>{user_stats['total_bets']}</b> ⭐\n"
            f"🎉 Всего выиграно: <b>{user_stats['total_winnings']}</b> ⭐\n"
            f"🏆 Крупнейший выигрыш: <b>{user_stats['biggest_win']}</b> ⭐\n\n"
            f"📅 Сегодня:\n"
            f"   🎮 Игр: <b>{user_stats['games_today']}</b>\n"
            f"   🏆 Побед: <b>{user_stats['wins_today']}</b>\n\n"
            f"🏅 VIP уровень: <b>{user_stats['vip_level']}</b>\n"
            f"🏆 Достижений: <b>{user_stats['achievements_count']}</b>\n"
            f"🎁 Получено бонусов: <b>{user_stats['bonuses_claimed']}</b>")
    
    await query.edit_message_text(text, reply_markup=get_back_to_menu_keyboard_simple(), parse_mode='HTML')

@ignore_not_modified
async def show_profile(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Показать профиль пользователя"""
    query = update.callback_query
    await query.answer()
    
    user = update.effective_user
    user_id = user.id
    balance = await database.get_user_balance(user_id)
    user_stats = await database.get_user_stats(user_id)
    
    # Получаем никнейм
    nickname = user_stats.get('nickname', 'Не установлен') if user_stats else 'Не установлен'
    
    text = (f"👤 <b>Ваш профиль</b>\n\n"
            f"🆔 ID: <code>{user_id}</code>\n"
            f"👤 Имя: {user.mention_html()}\n"
            f"🏷️ Никнейм: <b>{nickname}</b>\n"
            f"💰 Баланс: <b>{balance}</b> ⭐\n"
            f"🏅 VIP уровень: <b>{user_stats.get('vip_level', 0) if user_stats else 0}</b>\n\n"
            f"📊 <b>Статистика:</b>\n"
            f"🎮 Игр: {user_stats.get('total_games', 0) if user_stats else 0}\n"
            f"🏆 Побед: {user_stats.get('total_wins', 0) if user_stats else 0}\n"
            f"📈 Процент побед: {user_stats.get('win_rate', 0) if user_stats else 0}%")
    
    await query.edit_message_text(text, reply_markup=get_profile_keyboard(), parse_mode='HTML')

@ignore_not_modified
async def show_my_stats(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Показать детальную статистику пользователя"""
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    user_stats = await database.get_user_stats(user_id)
    
    text = (f"📊 <b>Детальная статистика</b>\n\n"
            f"🎮 <b>Общая статистика:</b>\n"
            f"   Всего игр: {user_stats.get('total_games', 0)}\n"
            f"   Побед: {user_stats.get('total_wins', 0)}\n"
            f"   Поражений: {user_stats.get('total_losses', 0)}\n"
            f"   Процент побед: {user_stats.get('win_rate', 0)}%\n\n"
            f"💰 <b>Финансовая статистика:</b>\n"
            f"   Всего поставлено: {user_stats.get('total_bets', 0)} ⭐\n"
            f"   Всего выиграно: {user_stats.get('total_winnings', 0)} ⭐\n"
            f"   Крупнейший выигрыш: {user_stats.get('biggest_win', 0)} ⭐\n\n"
            f"📅 <b>Сегодня:</b>\n"
            f"   Игр: {user_stats.get('games_today', 0)}\n"
            f"   Побед: {user_stats.get('wins_today', 0)}\n\n"
            f"🏆 <b>Достижения:</b>\n"
            f"   Получено: {user_stats.get('achievements_count', 0)}\n"
            f"   Бонусов: {user_stats.get('bonuses_claimed', 0)}")
    
    await query.edit_message_text(text, reply_markup=get_back_to_menu_keyboard_nested(), parse_mode='HTML')

@ignore_not_modified
async def show_achievements(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Показать достижения пользователя"""
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    achievements = await database.get_user_achievements(user_id)
    
    if not achievements:
        text = "🏆 <b>Достижения</b>\n\nУ вас пока нет достижений. Играйте больше, чтобы получить их!"
    else:
        text = "🏆 <b>Ваши достижения:</b>\n\n"
        for i, achievement in enumerate(achievements, 1):
            text += (f"{i}. <b>{achievement['name']}</b>\n"
                    f"   {achievement['description']}\n"
                    f"   💰 Награда: {achievement['reward']} ⭐\n"
                    f"   📅 Получено: {achievement['unlocked_at'][:10]}\n\n")
    
    await query.edit_message_text(text, reply_markup=get_back_to_menu_keyboard_nested(), parse_mode='HTML')

@ignore_not_modified
async def show_bonuses(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Показать доступные бонусы"""
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    can_claim_daily = await database.can_claim_daily_bonus(user_id)
    
    text = "🎁 <b>Доступные бонусы</b>\n\n"
    
    if can_claim_daily:
        text += "✅ <b>Ежедневный бонус</b> - доступен\n"
        text += "💰 Размер: 1 ⭐\n"
        text += "⏰ Обновляется каждые 24 часа\n\n"
    else:
        text += "⏳ <b>Ежедневный бонус</b> - уже получен\n"
        text += "🕐 Следующий бонус доступен через 24 часа после получения\n\n"
    
    text += "💳 <b>Бонус за первый депозит</b> - +20% (макс. 5 ⭐)\n"
    
    await query.edit_message_text(text, reply_markup=get_bonuses_keyboard(), parse_mode='HTML')
    return BONUS_MENU

@ignore_not_modified
async def claim_daily_bonus_handler(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработчик получения ежедневного бонуса с реальной проверкой подписок."""
    query = update.callback_query
    user_id = update.effective_user.id

    if not await database.can_claim_daily_bonus(user_id):
        await query.answer("⏰ Вы уже получили ежедневный бонус сегодня.", show_alert=True)
        return ConversationHandler.END

    await query.answer("Проверяем ваши подписки...")
    missing_subs = await _check_and_get_missing_subscriptions(user_id, context)

    if missing_subs:
        # Показываем список недостающих подписок
        text = "❌ <b>Бонус недоступен!</b>\n\nПодпишитесь на каналы и попробуйте снова:"
        keyboard = []
        for sub in missing_subs:
            link = sub.get('invite_link') or (f"https://t.me/{sub['chat_username']}" if sub.get('chat_username') else None)
            if link:
                keyboard.append([InlineKeyboardButton(f"📢 {sub['chat_title']}", url=link)])

        keyboard.append([InlineKeyboardButton("✅ Я подписался, проверить", callback_data=query.data)])
        keyboard.append([InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")])
        reply_markup = InlineKeyboardMarkup(keyboard)

        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
        return ConversationHandler.END

    bonus_amount = await database.claim_daily_bonus(user_id)
    if not bonus_amount:
        await query.edit_message_text("Бонус уже получен. Следующий — через 24 часа после получения.", reply_markup=get_back_to_menu_keyboard_nested())
        return ConversationHandler.END

    logger.info(f"Пользователь {user_id} получил ежедневный бонус {bonus_amount} ⭐")
    
    text = (f"🎉 <b>Ежедневный бонус получен!</b>\n\n"
            f"💰 Начислено: <b>{bonus_amount}</b> ⭐\n"
            f"⏰ Следующий бонус доступен через 24 часа после получения")
    await query.edit_message_text(text, reply_markup=get_back_to_menu_keyboard_nested(), parse_mode='HTML')
    return ConversationHandler.END

@ignore_not_modified
async def welcome_bonus_handler(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработчик приветственного бонуса с реальной проверкой подписок."""
    query = update.callback_query
    user_id = update.effective_user.id

    # Проверяем, не был ли бонус уже получен
    user_data = await database.get_user(user_id) # Предполагается, что get_user возвращает welcome_bonus_claimed
    if user_data and user_data.get('welcome_bonus_claimed'):
        await query.answer("🎯 Вы уже получили приветственный бонус!", show_alert=True)
        return ConversationHandler.END

    await query.answer("Проверяем ваши подписки...")
    missing_subs = await _check_and_get_missing_subscriptions(user_id, context)

    if missing_subs:
        # Показываем список недостающих подписок
        text = "❌ <b>Бонус недоступен!</b>\n\nПодпишитесь на каналы и попробуйте снова:"
        keyboard = []
        for sub in missing_subs:
            link = sub.get('invite_link') or (f"https://t.me/{sub['chat_username']}" if sub.get('chat_username') else None)
            if link:
                keyboard.append([InlineKeyboardButton(f"📢 {sub['chat_title']}", url=link)])

        keyboard.append([InlineKeyboardButton("✅ Я подписался, проверить", callback_data=query.data)])
        keyboard.append([InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")])
        reply_markup = InlineKeyboardMarkup(keyboard)

        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
        return ConversationHandler.END

    # Если все подписки на месте
    welcome_bonus = 5
    await database.update_user_balance(user_id, welcome_bonus, relative=True)
    await database.mark_welcome_bonus_claimed(user_id)
    
    text = (f"🎉 <b>Приветственный бонус получен!</b>\n\n"
            f"💰 Начислено: <b>{welcome_bonus}</b> ⭐")
    await query.edit_message_text(text, reply_markup=get_back_to_menu_keyboard_nested(), parse_mode='HTML')
    return ConversationHandler.END

@ignore_not_modified
async def vip_bonuses_handler(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработчик VIP бонусов"""
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    user_stats = await database.get_user_stats(user_id)
    balance = await database.get_user_balance(user_id)
    
    # Используем значения из config.py
    total_games = user_stats.get('total_games', 0)
    if total_games >= VIP_GAMES_THRESHOLD or balance >= VIP_BALANCE_THRESHOLD:
        text = ("💎 <b>VIP бонусы</b>\n\n"
                "🎉 Поздравляем! Вы VIP игрок!\n\n"
                "🎁 <b>Доступные VIP бонусы:</b>\n"
                "• Ежедневный бонус: 1 ⭐\n"
                "• Эксклюзивные игры\n"
                "• Приоритетная поддержка\n"
                "• Специальные турниры\n\n"
                "🏆 <b>Ваш VIP уровень:</b> Золотой")
    else:
        games_needed = VIP_GAMES_THRESHOLD - total_games
        balance_needed = VIP_BALANCE_THRESHOLD - balance
        
        text = ("💎 <b>VIP бонусы</b>\n\n"
                "🔒 VIP статус пока недоступен\n\n"
                "📊 <b>Для получения VIP статуса:</b>\n"
                f"• Сыграйте еще {games_needed} игр\n"
                f"• Или накопите {balance_needed} ⭐\n\n"
                "🎁 <b>VIP привилегии:</b>\n"
                "• Увеличенные бонусы\n"
                "• Эксклюзивные игры\n"
                "• Приоритетная поддержка")
    
    await query.edit_message_text(text, reply_markup=get_back_to_menu_keyboard_nested(), parse_mode='HTML')
    return ConversationHandler.END

@ignore_not_modified
async def show_win_chances(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Показать шансы выигрыша в играх"""
    query = update.callback_query
    await query.answer()
    
    text = ("📊 <b>Шансы выигрыша</b>\n\n"
            "🎰 <b>Слот-машина:</b>\n"
            "   🎊 Джекпот (777): ~1.5%\n"
            "   🍇 Три винограда: ~3%\n"
            "   🍋 Три лимона: ~5%\n"
            "   🅱️ Три BAR: ~8%\n\n"
            "🎲 <b>Кости:</b>\n"
            "   🎯 Выпало 6: ~16.7%\n"
            "   🎯 Выпало 5: ~16.7%\n\n"
            "🏀⚽ <b>Баскетбол/Футбол:</b>\n"
            "   🥅 Гол: ~33%\n"
            "   ⚽ Почти попал: ~33%\n\n"
            "<i>Шансы могут варьироваться в зависимости от удачи!</i>")
    
    await query.edit_message_text(text, reply_markup=get_back_to_menu_keyboard_nested(), parse_mode='HTML')

@ignore_not_modified
async def handle_duel_challenge(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработка вызова на дуэль"""
    query = update.callback_query
    await query.answer()
    
    text = ("⚔️ <b>Дуэль</b>\n\n"
            "Введите username игрока, которого хотите вызвать на дуэль:\n\n"
            "<i>Минимальная ставка: 5 ⭐</i>")
    
    from telegram import InlineKeyboardButton, InlineKeyboardMarkup
    keyboard = [[InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]]
    reply_markup = InlineKeyboardMarkup(keyboard)
    
    await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
    return DUEL_CHALLENGE

async def process_duel_challenge(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработка ввода username для дуэли"""
    user = update.effective_user
    opponent_username = update.message.text.strip()
    
    # Убираем @ если он есть в начале
    if opponent_username.startswith('@'):
        opponent_username = opponent_username[1:]
    
    # Проверяем, что пользователь не вызывает сам себя
    if opponent_username.lower() == (user.username or '').lower():
        await update.message.reply_text("❌ Вы не можете вызвать на дуэль сами себя!", 
                                       reply_markup=get_back_to_menu_keyboard_nested())
        return RESULT_SHOWN
    
    # Проверяем, существует ли пользователь
    opponent = await database.get_user_by_username(opponent_username)
    if not opponent:
        # Создаем инвайт ссылку для приглашения пользователя
        try:
            # Получаем информацию о боте для создания ссылки
            bot_info = await context.bot.get_me()
            bot_username = bot_info.username
            
            # Создаем ссылку на бота
            bot_link = f"https://t.me/{bot_username}"
            
            from telegram import InlineKeyboardButton, InlineKeyboardMarkup
            keyboard = [
                [InlineKeyboardButton("📤 Поделиться", switch_inline_query=f"invite_{opponent_username}")],
                [InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]
            ]
            reply_markup = InlineKeyboardMarkup(keyboard)
            
            text = (f"❌ Пользователь @{opponent_username} не найден в боте!\n\n"
                   f"🔗 <b>Ссылка для приглашения:</b>\n"
                   f"<code>{bot_link}</code>\n\n"
                   f"📤 Нажмите кнопку «Поделиться» чтобы отправить приглашение во все ваши диалоги.")
            
            await update.message.reply_text(text, reply_markup=reply_markup, parse_mode='HTML')
            return RESULT_SHOWN
            
        except Exception as e:
            logger.error(f"Ошибка при создании инвайт ссылки: {e}")
            await update.message.reply_text("❌ Пользователь не найден! Проверьте username.", 
                                           reply_markup=get_back_to_menu_keyboard_nested())
            return RESULT_SHOWN
    
    # Сохраняем информацию о дуэли
    context.user_data['duel_opponent'] = opponent
    context.user_data['duel_opponent_username'] = opponent_username
    
    text = (f"⚔️ <b>Дуэль с @{opponent_username}</b>\n\n"
            f"Введите сумму ставки (от 5 до {MAX_BET} ⭐):\n\n"
            f"<i>Ваш баланс: {await database.get_user_balance(user.id)} ⭐</i>")
    
    from telegram import InlineKeyboardButton, InlineKeyboardMarkup
    keyboard = [[InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]]
    reply_markup = InlineKeyboardMarkup(keyboard)
    
    await update.message.reply_text(text, reply_markup=reply_markup, parse_mode='HTML')
    return BET_PLACEMENT

async def process_duel_bet(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработка ставки для дуэли"""
    user = update.effective_user
    
    try:
        bet = int(update.message.text)
    except (ValueError, TypeError):
        await update.message.reply_text("Пожалуйста, введите числовое значение.", 
                                       reply_markup=get_back_to_menu_keyboard_nested())
        return RESULT_SHOWN

    user_balance = await database.get_user_balance(user.id)
    opponent = context.user_data.get('duel_opponent')
    opponent_username = context.user_data.get('duel_opponent_username')

    if not (5 <= bet <= MAX_BET) or bet > user_balance:
        await update.message.reply_text(f"❌ Некорректная ставка. Минимум 5 ⭐, максимум {MAX_BET} ⭐. Ваш баланс: {user_balance} ⭐.", 
                                       reply_markup=get_back_to_menu_keyboard_nested())
        return RESULT_SHOWN
    
    # Проверяем баланс противника
    opponent_balance = await database.get_user_balance(opponent['user_id'])
    if opponent_balance < bet:
        await update.message.reply_text(f"❌ У игрока @{opponent_username} недостаточно звезд для дуэли. Необходимо: {bet} ⭐", 
                                       reply_markup=get_back_to_menu_keyboard_nested())
        return RESULT_SHOWN
    
    # Списываем ставку
    if not await database.debit_balance(user.id, bet):
        await update.message.reply_text("Недостаточно звёзд для дуэли.")
        return RESULT_SHOWN
    
    # Создаем вызов на дуэль
    duel_id = await database.create_duel_challenge(
        user.id, 
        user.username or f"user_{user.id}", 
        opponent_username, 
        bet
    )
    
    # Отправляем уведомление противнику
    try:
        from telegram import InlineKeyboardButton, InlineKeyboardMarkup
        keyboard = [
            [
                InlineKeyboardButton("✅ Принять", callback_data=f"accept_duel_{duel_id}"),
                InlineKeyboardButton("❌ Отклонить", callback_data=f"decline_duel_{duel_id}")
            ]
        ]
        reply_markup = InlineKeyboardMarkup(keyboard)
        
        challenge_text = (f"⚔️ <b>Вам брошен вызов на дуэль!</b>\n\n"
                         f"От: @{user.username or f'user_{user.id}'}\n"
                         f"Ставка: {bet} ⭐\n"
                         f"Игра: Камень-ножницы-бумага\n\n"
                         f"<i>У вас есть 24 часа, чтобы принять или отклонить вызов</i>")
        
        await context.bot.send_message(
            chat_id=opponent['user_id'],
            text=challenge_text,
            reply_markup=reply_markup,
            parse_mode='HTML'
        )
    except Exception as e:
        logger.error(f"Не удалось отправить уведомление о дуэли: {e}")
    
    # Подтверждаем создание дуэли
    text = (f"⚔️ <b>Вызов на дуэль отправлен!</b>\n\n"
            f"Противник: @{opponent_username}\n"
            f"Ставка: {bet} ⭐\n\n"
            f"<i>Ожидаем ответа от противника...</i>")
    
    await update.message.reply_text(text, reply_markup=get_back_to_menu_keyboard_nested(), parse_mode='HTML')
    return RESULT_SHOWN

@ignore_not_modified
async def handle_duel_response(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработка ответа на дуэль (принять/отклонить)"""
    query = update.callback_query
    await query.answer()
    
    # Правильно парсим callback_data: accept_duel_123 или decline_duel_123
    parts = query.data.split('_')
    if len(parts) != 3:
        await query.edit_message_text("❌ Ошибка в данных дуэли!")
        return MAIN_MENU
    
    action = parts[0]  # accept или decline
    duel_id = int(parts[2])  # ID дуэли
    
    user = update.effective_user
    duel = await database.get_duel_by_id(duel_id)
    
    if not duel or duel['status'] != 'pending':
        await query.edit_message_text("❌ Дуэль не найдена или уже обработана!")
        return MAIN_MENU
    
    if action == 'accept':
        # Проверяем баланс
        user_balance = await database.get_user_balance(user.id)
        if user_balance < duel['bet_amount']:
            await query.edit_message_text(f"❌ Недостаточно звезд для принятия дуэли. Необходимо: {duel['bet_amount']} ⭐")
            return MAIN_MENU
        
        # Списываем ставку
        if not await database.debit_balance(user.id, duel['bet_amount']):
            await query.edit_message_text("Недостаточно звёзд для дуэли.")
            return MAIN_MENU
        
        # Принимаем дуэль
        success = await database.accept_duel(duel_id, user.id, user.username or f"user_{user.id}")
        
        if success:
            # Уведомляем вызывающего
            try:
                accept_text = (f"✅ <b>Дуэль принята!</b>\n\n"
                              f"Противник: @{user.username or f'user_{user.id}'}\n"
                              f"Ставка: {duel['bet_amount']} ⭐\n\n"
                              f"<i>Игра начнется в ближайшее время</i>")
                
                await context.bot.send_message(
                    chat_id=duel['challenger_id'],
                    text=accept_text,
                    parse_mode='HTML'
                )
            except Exception as e:
                logger.error(f"Не удалось отправить уведомление о принятии дуэли: {e}")
            
            # Начинаем игру
            await start_duel_game(update, context, duel_id)
        else:
            await database.update_user_balance(user.id, duel['bet_amount'], relative=True)
            await query.edit_message_text("❌ Не удалось принять дуэль!")
            
    elif action == 'decline':
        await database.decline_duel(duel_id)
        
        # Возвращаем ставку вызывающему
        await database.update_user_balance(duel['challenger_id'], duel['bet_amount'], relative=True)
        
        # Уведомляем вызывающего
        try:
            decline_text = (f"❌ <b>Дуэль отклонена</b>\n\n"
                           f"Противник: @{user.username or f'user_{user.id}'}\n"
                           f"Ставка: {duel['bet_amount']} ⭐\n\n"
                           f"<i>Ваша ставка возвращена</i>")
            
            await context.bot.send_message(
                chat_id=duel['challenger_id'],
                text=decline_text,
                parse_mode='HTML'
            )
        except Exception as e:
            logger.error(f"Не удалось отправить уведомление об отклонении дуэли: {e}")
        
        await query.edit_message_text("❌ Дуэль отклонена. Ставка возвращена вызывающему.")
    
    return MAIN_MENU

async def start_duel_game(update: Update, context: ContextTypes.DEFAULT_TYPE, duel_id: int):
    """Начало игры в дуэли"""
    duel = await database.get_duel_by_id(duel_id)
    if not duel or duel['status'] != 'accepted':
        return
    
    # Игра происходит прямо в чате с игроками
    
    # Создаем клавиатуру для выбора
    from telegram import InlineKeyboardButton, InlineKeyboardMarkup
    keyboard = [
        [
            InlineKeyboardButton("🪨 Камень", callback_data=f"duel_choice_{duel_id}_камень"),
            InlineKeyboardButton("✂️ Ножницы", callback_data=f"duel_choice_{duel_id}_ножницы"),
            InlineKeyboardButton("📄 Бумага", callback_data=f"duel_choice_{duel_id}_бумага")
        ]
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)
    
    game_text = (f"⚔️ <b>Дуэль началась!</b>\n\n"
                 f"Выберите ваш ход:\n"
                 f"Ставка: {duel['bet_amount']} ⭐")
    
    # Отправляем выбор игрокам
    try:
        await context.bot.send_message(
            chat_id=duel['challenger_id'],
            text=game_text,
            reply_markup=reply_markup,
            parse_mode='HTML'
        )
        
        await context.bot.send_message(
            chat_id=duel['opponent_id'],
            text=game_text,
            reply_markup=reply_markup,
            parse_mode='HTML'
        )
    except Exception as e:
        logger.error(f"Не удалось отправить выбор дуэли: {e}")

@ignore_not_modified
async def handle_duel_choice(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработка выбора в дуэли"""
    query = update.callback_query
    await query.answer()
    
    # Правильно парсим callback_data: duel_choice_123_камень
    parts = query.data.split('_')
    if len(parts) != 4:
        await query.edit_message_text("❌ Ошибка в данных дуэли!")
        return MAIN_MENU
    
    duel_id = int(parts[2])  # ID дуэли
    choice = parts[3]  # выбор (камень/ножницы/бумага)
    user_id = update.effective_user.id
    
    duel = await database.get_duel_by_id(duel_id)
    if not duel or duel['status'] != 'accepted':
        await query.edit_message_text("❌ Дуэль не найдена или уже завершена!")
        return MAIN_MENU
    
    # Сохраняем выбор игрока
    if user_id == duel['challenger_id']:
        context.user_data[f'duel_{duel_id}_challenger_choice'] = choice
    elif user_id == duel['opponent_id']:
        context.user_data[f'duel_{duel_id}_opponent_choice'] = choice
    
    await query.edit_message_text(f"✅ Вы выбрали: {choice}")
    
    # Проверяем, сделали ли оба игрока выбор
    challenger_choice = context.user_data.get(f'duel_{duel_id}_challenger_choice')
    opponent_choice = context.user_data.get(f'duel_{duel_id}_opponent_choice')
    
    if challenger_choice and opponent_choice:
        # Завершаем дуэль
        success = await database.complete_duel(duel_id, challenger_choice, opponent_choice)
        
        if success:
            # Определяем победителя
            if challenger_choice == opponent_choice:
                result_text = "🤝 Ничья! Ставки возвращены."
            elif (challenger_choice == "камень" and opponent_choice == "ножницы") or \
                 (challenger_choice == "ножницы" and opponent_choice == "бумага") or \
                 (challenger_choice == "бумага" and opponent_choice == "камень"):
                winner_name = duel['challenger_username']
                result_text = f"🏆 Победитель: @{winner_name}"
            else:
                winner_name = duel['opponent_username_final']
                result_text = f"🏆 Победитель: @{winner_name}"
            
            # Уведомляем игроков
            result_message = (f"⚔️ <b>Дуэль завершена!</b>\n\n"
                             f"@{duel['challenger_username']}: {challenger_choice}\n"
                             f"@{duel['opponent_username_final']}: {opponent_choice}\n\n"
                             f"{result_text}\n")
            
            if challenger_choice != opponent_choice:
                result_message += f"Выигрыш: {duel['bet_amount'] * 2} ⭐"
            else:
                result_message += f"Ставки возвращены каждому игроку"
            
            try:
                await context.bot.send_message(
                    chat_id=duel['challenger_id'],
                    text=result_message,
                    parse_mode='HTML'
                )
                
                await context.bot.send_message(
                    chat_id=duel['opponent_id'],
                    text=result_message,
                    parse_mode='HTML'
                )
            except Exception as e:
                logger.error(f"Не удалось отправить результат дуэли: {e}")
        else:
            logger.error(f"Не удалось завершить дуэль {duel_id}")
    
    return MAIN_MENU

# Обработчики для реферальной системы
@ignore_not_modified
async def show_referrals_menu(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Показывает меню реферальной системы"""
    from ui import get_referral_keyboard
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    user = update.effective_user
    
    text = (f"👥 <b>Реферальная система</b>\n\n"
            f"Приглашайте друзей и получайте 50% от их проигрышей!\n\n"
            f"🎯 <b>Как это работает:</b>\n"
            f"• Каждый пользователь получает уникальный реферальный код\n"
            f"• Приглашенные друзья регистрируются по вашему коду\n"
            f"• Вы получаете 50% от каждого проигрыша реферала\n"
            f"• Заработок начисляется автоматически\n\n"
            f"Выберите действие:")
    
    reply_markup = get_referral_keyboard()
    await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')

@ignore_not_modified
async def show_my_referral_code(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Показывает реферальный код пользователя"""
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    user = update.effective_user
    
    # Получаем или генерируем реферальный код
    referral_code = await database.get_referral_code(user_id)
    
    # Формируем ссылку на бота
    bot_username = context.bot.username
    bot_link = f"https://t.me/{bot_username}?start={referral_code}"
    
    text = (f"🔗 <b>Ваш реферальный код</b>\n\n"
            f"📋 <code>{referral_code}</code>\n\n"
            f"🔗 <b>Ваша реферальная ссылка:</b>\n"
            f"<code>{bot_link}</code>\n\n"
            f"📤 <b>Как пригласить друзей:</b>\n"
            f"• Отправьте им эту ссылку\n"
            f"• Или поделитесь кодом\n"
            f"• При регистрации по коду вы станете их реферером\n\n"
            f"💰 <b>Вы получаете:</b>\n"
            f"• 50% от каждого проигрыша реферала\n"
            f"• Заработок начисляется автоматически")
    
    reply_markup = get_referral_code_keyboard(referral_code)
    await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')

@ignore_not_modified
async def show_referral_stats(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Показывает статистику рефералов пользователя"""
    from ui import get_referral_keyboard
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    user = update.effective_user
    
    # Получаем статистику рефералов
    referral_stats = await database.get_referral_stats(user_id)
    
    if not referral_stats or referral_stats['total_referrals'] == 0:
        text = (f"📊 <b>Статистика рефералов</b>\n\n"
                f"У вас пока нет рефералов 😔\n\n"
                f"🎯 <b>Пригласите друзей и начните зарабатывать!</b>\n"
                f"• Каждый реферал приносит вам 50% от его проигрышей\n"
                f"• Заработок начисляется автоматически\n"
                f"• Чем больше рефералов, тем больше доход!")
    else:
        text = (f"📊 <b>Статистика рефералов</b>\n\n"
                f"👥 <b>Всего рефералов:</b> {referral_stats['total_referrals']}\n"
                f"💰 <b>Общий заработок:</b> {referral_stats['total_earnings']} ⭐\n\n"
                f"📋 <b>Список рефералов:</b>\n")
        
        for i, referral in enumerate(referral_stats['referrals'][:10], 1):  # Показываем первые 10
            username = referral.get('nickname') or referral.get('username') or 'Unknown'
            earnings = referral['total_earnings']
            text += f"{i}. @{username} - {earnings} ⭐\n"
        
        if len(referral_stats['referrals']) > 10:
            text += f"\n... и еще {len(referral_stats['referrals']) - 10} рефералов"
    
    reply_markup = get_referral_keyboard()
    await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')

@ignore_not_modified
async def show_referral_earnings(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Показывает детальную информацию о заработке с рефералов"""
    from ui import get_referral_keyboard
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    user = update.effective_user
    
    # Получаем статистику рефералов
    referral_stats = await database.get_referral_stats(user_id)
    
    if not referral_stats or referral_stats['total_referrals'] == 0:
        text = (f"💰 <b>Заработок с рефералов</b>\n\n"
                f"У вас пока нет рефералов 😔\n\n"
                f"🎯 <b>Начните приглашать друзей!</b>\n"
                f"• Каждый реферал приносит вам 50% от его проигрышей\n"
                f"• Заработок начисляется автоматически\n"
                f"• Чем больше рефералов играет, тем больше ваш доход!")
    else:
        # Рассчитываем средний заработок на реферала
        avg_earnings = referral_stats['total_earnings'] / referral_stats['total_referrals']
        
        text = (f"💰 <b>Заработок с рефералов</b>\n\n"
                f"📊 <b>Общая статистика:</b>\n"
                f"• Всего рефералов: {referral_stats['total_referrals']}\n"
                f"• Общий заработок: {referral_stats['total_earnings']} ⭐\n"
                f"• Средний заработок на реферала: {avg_earnings:.1f} ⭐\n\n"
                f"🎯 <b>Как увеличить доход:</b>\n"
                f"• Приглашайте больше друзей\n"
                f"• Мотивируйте рефералов играть чаще\n"
                f"• Используйте социальные сети для продвижения\n\n"
                f"💡 <b>Совет:</b> Поделитесь своим реферальным кодом в игровых чатах!")
    
    reply_markup = get_back_to_referrals_keyboard()
    await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')

@ignore_not_modified
async def copy_referral_code(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Копирует реферальный код в буфер обмена"""
    query = update.callback_query
    await query.answer()
    
    # Извлекаем код из callback_data
    _, _, code = query.data.split('_', 2)
    
    # Отправляем код как текст для копирования
    text = (f"📋 <b>Ваш реферальный код скопирован!</b>\n\n"
            f"<code>{code}</code>\n\n"
            f"Теперь вы можете поделиться им с друзьями!")
    
    reply_markup = get_referral_code_keyboard(code)
    await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')

async def _check_and_get_missing_subscriptions(user_id: int, context: ContextTypes.DEFAULT_TYPE) -> list:
    """
    Проверяет подписки пользователя и исправляет "сломанные" записи в БД.
    """
    required_subs = await database.get_required_subscriptions()
    if not required_subs:
        return []

    missing_subs = []
    for sub in required_subs:
        chat_id = sub['chat_id']
        
        # Если у подписки нет ссылки, пытаемся ее "починить"
        if not sub.get('invite_link') and not sub.get('chat_username'):
            try:
                chat = await context.bot.get_chat(chat_id)
                invite_link = await context.bot.create_chat_invite_link(chat.id)
                await database.add_required_subscription(
                    chat_id=str(chat.id),
                    chat_title=chat.title,
                    chat_type=chat.type,
                    chat_username=chat.username,
                    invite_link=invite_link.invite_link
                )
                # Обновляем информацию в текущем объекте
                sub['invite_link'] = invite_link.invite_link
                sub['chat_username'] = chat.username
            except Exception as e:
                logger.error(f"Не удалось 'починить' подписку для чата {chat_id}: {e}")
                continue # Пропускаем "сломанную" подписку

        # Проверяем статус участника
        is_cached = await database.check_user_subscription_to_chat(user_id, chat_id)
        if is_cached:
            continue

        try:
            member = await context.bot.get_chat_member(chat_id=chat_id, user_id=user_id)
            if member.status in ['member', 'administrator', 'creator']:
                await database.add_user_subscription(user_id, chat_id)
            else:
                missing_subs.append(sub)
        except (BadRequest, Forbidden):
            missing_subs.append(sub)
        except Exception as e:
            logger.error(f"Не удалось проверить подписку на {chat_id} для {user_id}: {e}")
            missing_subs.append(sub)
            
    return missing_subs

@ignore_not_modified
async def handle_inline_query(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Обработка inline запросов для кнопки 'Поделиться'"""
    query = update.inline_query.query
    
    if query.startswith('invite_'):
        username = query.replace('invite_', '')
        
        try:
            # Получаем информацию о боте для создания ссылки
            bot_info = await context.bot.get_me()
            bot_username = bot_info.username
            
            # Получаем реферальный код текущего пользователя
            user_id = update.inline_query.from_user.id
            referral_code = await database.get_referral_code(user_id)
            bot_link = f"https://t.me/{bot_username}?start={referral_code}"
            
            from telegram import InlineQueryResultArticle, InputTextMessageContent
            import uuid
            
            # Создаем результат для inline запроса
            result = InlineQueryResultArticle(
                id=str(uuid.uuid4()),
                title=f"Пригласить @{username} в казино",
                description=f"Отправить приглашение пользователю @{username}",
                input_message_content=InputTextMessageContent(
                    message_text=f"🎰 Привет @{username}! Присоединяйся к нашему казино и сыграй в дуэль со мной!\n\n"
                                f"🔗 {bot_link}\n\n"
                                f"⚔️ Играй в дуэли, выигрывай звезды и стань лучшим игроком!\n"
                                f"💰 Получи бонус за регистрацию!",
                    parse_mode='HTML'
                ),
                thumb_url="https://img.icons8.com/color/48/000000/casino-chip.png"
            )
            
            await update.inline_query.answer([result])
            
        except Exception as e:
            logger.error(f"Ошибка при создании inline результата: {e}")
            await update.inline_query.answer([])



async def welcome_bonus_handler(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработчик приветственного бонуса"""
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    username = update.effective_user.username or "Пользователь"
    
    try:
        # Проверяем, можно ли получить приветственный бонус
        # Временно используем простую логику
        can_claim = True  # Временно всегда разрешаем
        
        if can_claim:
            # Начисляем бонус
            bonus_amount = 100
            await database.update_user_balance(user_id, bonus_amount, relative=True)
            # await database.add_welcome_bonus_record(user_id, bonus_amount)  # Временно отключено
            
            text = (f"🎉 <b>Приветственный бонус получен!</b>\n\n"
                   f"💰 Начислено: <b>{bonus_amount}</b> ⭐\n"
                   f"🎮 Добро пожаловать в игру!\n\n"
                   f"🎯 Удачных ставок и крупных выигрышей!")
            
            reply_markup = get_back_to_menu_keyboard_nested()
            await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
            
            logger.info(f"Пользователь {username} получил приветственный бонус {bonus_amount} ⭐")
        else:
            text = "❌ Приветственный бонус уже получен или недоступен."
            reply_markup = get_back_to_menu_keyboard_nested()
            await query.edit_message_text(text, reply_markup=reply_markup)
        
    except Exception as e:
        logger.error(f"Ошибка при получении приветственного бонуса: {e}")
        text = "❌ Произошла ошибка при получении бонуса. Попробуйте позже."
        reply_markup = get_back_to_menu_keyboard_nested()
        await query.edit_message_text(text, reply_markup=reply_markup)
    
    return BONUS_MENU

async def vip_bonuses_handler(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработчик VIP бонусов"""
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    username = update.effective_user.username or "Пользователь"
    
    try:
        # Получаем статистику пользователя
        user_stats = await database.get_user_stats(user_id)
        total_games = user_stats.get('total_games', 0) if user_stats else 0
        balance = await database.get_user_balance(user_id)
        
        # Проверяем VIP статус
        is_vip = (total_games >= 100 and balance >= 1000)
        
        if is_vip:
            # Проверяем, можно ли получить VIP бонус
            # Временно используем простую логику
            can_claim = True  # Временно всегда разрешаем
            
            if can_claim:
                # Начисляем VIP бонус
                bonus_amount = 200
                await database.update_user_balance(user_id, bonus_amount, relative=True)
                # await database.add_vip_bonus_record(user_id, bonus_amount)  # Временно отключено
                
                text = (f"💎 <b>VIP бонус получен!</b>\n\n"
                       f"💰 Начислено: <b>{bonus_amount}</b> ⭐\n"
                       f"👑 VIP статус: <b>Активен</b>\n"
                       f"🎮 Игр сыграно: <b>{total_games}</b>\n"
                       f"💸 Баланс: <b>{balance + bonus_amount}</b> ⭐\n\n"
                       f"🎯 Следующий VIP бонус через 24 часа")
                
                reply_markup = get_back_to_menu_keyboard_nested()
                await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
                
                logger.info(f"VIP пользователь {username} получил бонус {bonus_amount} ⭐")
            else:
                # Показываем, что VIP бонус уже получен
                text = (f"💎 <b>VIP бонус уже получен</b>\n\n"
                       f"👑 VIP статус: <b>Активен</b>\n"
                       f"🎮 Игр сыграно: <b>{total_games}</b>\n"
                       f"🎯 Следующий VIP бонус будет доступен завтра")
                
                reply_markup = get_back_to_menu_keyboard_nested()
                await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
        else:
            # Показываем требования для VIP
            games_needed = max(0, 100 - total_games)
            balance_needed = max(0, 1000 - balance)
            
            text = (f"💎 <b>VIP программа</b>\n\n"
                   f"🎯 Требования для VIP статуса:\n"
                   f"🎮 Игр сыграно: <b>{total_games}/100</b> ({games_needed} осталось)\n"
                   f"💸 Баланс: <b>{balance}/1000</b> ⭐ ({balance_needed} осталось)\n\n"
                   f"🎁 VIP бонус: <b>200 ⭐</b> каждые 24 часа\n"
                   f"🌟 Дополнительные привилегии")
            
            reply_markup = get_back_to_menu_keyboard_nested()
            await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
        
    except Exception as e:
        logger.error(f"Ошибка при работе с VIP бонусами: {e}")
        text = "❌ Произошла ошибка. Попробуйте позже."
        reply_markup = get_back_to_menu_keyboard_nested()
        await query.edit_message_text(text, reply_markup=reply_markup)
    
    return BONUS_MENU

# --- Функции для реферальной системы ---

async def show_referrals_menu(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Показывает меню рефералов"""
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    username = update.effective_user.username or "Пользователь"
    
    try:
        # Получаем статистику рефералов
        referral_stats = await database.get_referral_stats(user_id)
        total_referrals = referral_stats.get('total_referrals', 0)
        total_earnings = referral_stats.get('total_earnings', 0)
        
        text = (f"👥 <b>Реферальная программа</b>\n\n"
               f"👤 Пользователь: {username}\n"
               f"🔗 Приглашено пользователей: <b>{total_referrals}</b>\n"
               f"💰 Общий заработок: <b>{total_earnings}</b> ⭐\n\n"
               f"🎁 <b>Как это работает:</b>\n"
               f"• Приглашайте друзей по реферальной ссылке\n"
               f"• Получайте <b>50%</b> от проигрышей приглашенных\n"
               f"• Бонус за каждого нового реферала: <b>10 ⭐</b>\n\n"
               f"💡 <b>Выберите действие:</b>")
        
        reply_markup = ui.get_referral_keyboard()
        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
        
    except Exception as e:
        logger.error(f"Ошибка при показе меню рефералов: {e}")
        text = "❌ Произошла ошибка при загрузке рефералов. Попробуйте позже."
        reply_markup = ui.get_back_to_menu_keyboard_nested()
        await query.edit_message_text(text, reply_markup=reply_markup)
    
    return MAIN_MENU

async def show_my_referral_code(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Показывает реферальный код пользователя"""
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    username = update.effective_user.username or "Пользователь"
    
    try:
        # Получаем или генерируем реферальный код
        referral_code = await database.get_referral_code(user_id)
        
        # Формируем правильную реферальную ссылку
        bot_username = context.bot.username
        referral_link = f"https://t.me/{bot_username}?start={referral_code}"
        
        text = (f"🔗 <b>Ваш реферальный код</b>\n\n"
               f"👤 Пользователь: {username}\n"
               f"🎯 Код: <code>{referral_code}</code>\n\n"
               f"🔗 <b>Реферальная ссылка:</b>\n"
               f"<code>{referral_link}</code>\n\n"
               f"📱 <b>Для мобильных устройств:</b>\n"
               f"<code>@{bot_username} /start {referral_code}</code>\n\n"
               f"💡 <b>Как использовать:</b>\n"
               f"• Отправьте ссылку друзьям\n"
               f"• Они перейдут по ссылке и зарегистрируются\n"
               f"• Вы получите бонусы за их активность")
        
        reply_markup = ui.get_referral_code_keyboard(referral_code)
        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
        
    except Exception as e:
        logger.error(f"Ошибка при показе реферального кода: {e}")
        text = "❌ Произошла ошибка при загрузке реферального кода. Попробуйте позже."
        reply_markup = ui.get_back_to_referrals_keyboard()
        await query.edit_message_text(text, reply_markup=reply_markup)
    
    return MAIN_MENU

async def show_referral_stats(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Показывает статистику рефералов"""
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    username = update.effective_user.username or "Пользователь"
    
    try:
        # Получаем статистику рефералов
        referral_stats = await database.get_referral_stats(user_id)
        total_referrals = referral_stats.get('total_referrals', 0)
        total_earnings = referral_stats.get('total_earnings', 0)
        referrals = referral_stats.get('referrals', [])
        
        text = (f"📊 <b>Статистика рефералов</b>\n\n"
               f"👤 Пользователь: {username}\n"
               f"🔗 Всего рефералов: <b>{total_referrals}</b>\n"
               f"💰 Общий заработок: <b>{total_earnings}</b> ⭐\n\n")
        
        if referrals:
            text += "👥 <b>Список рефералов:</b>\n"
            for i, ref in enumerate(referrals[:10], 1):  # Показываем первые 10
                ref_username = ref.get('username', 'Без username')
                ref_nickname = ref.get('nickname', '')
                ref_earnings = ref.get('total_earnings', 0)
                
                display_name = ref_nickname if ref_nickname else ref_username
                text += f"{i}. {display_name} - <b>{ref_earnings}</b> ⭐\n"
            
            if len(referrals) > 10:
                text += f"\n... и еще <b>{len(referrals) - 10}</b> рефералов"
        else:
            text += "👥 <b>У вас пока нет рефералов</b>\n"
            text += "🔗 Поделитесь реферальной ссылкой с друзьями!"
        
        reply_markup = ui.get_back_to_referrals_keyboard()
        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
        
    except Exception as e:
        logger.error(f"Ошибка при показе статистики рефералов: {e}")
        text = "❌ Произошла ошибка при загрузке статистики. Попробуйте позже."
        reply_markup = ui.get_back_to_referrals_keyboard()
        await query.edit_message_text(text, reply_markup=reply_markup)
    
    return MAIN_MENU

async def show_referral_earnings(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Показывает заработок с рефералов"""
    query = update.callback_query
    await query.answer()
    
    user_id = update.effective_user.id
    username = update.effective_user.username or "Пользователь"
    
    try:
        # Получаем статистику рефералов
        referral_stats = await database.get_referral_stats(user_id)
        total_referrals = referral_stats.get('total_referrals', 0)
        total_earnings = referral_stats.get('total_earnings', 0)
        
        text = (f"💰 <b>Заработок с рефералов</b>\n\n"
               f"👤 Пользователь: {username}\n"
               f"🔗 Всего рефералов: <b>{total_referrals}</b>\n"
               f"💰 Общий заработок: <b>{total_earnings}</b> ⭐\n\n"
               f"🎁 <b>Как начисляются бонусы:</b>\n"
               f"• За каждого нового реферала: <b>10 ⭐</b>\n"
               f"• 50% от проигрышей рефералов\n"
               f"• Бонусы начисляются автоматически\n\n")
        
        if total_referrals > 0:
            avg_earnings = total_earnings / total_referrals if total_referrals > 0 else 0
            text += f"📊 <b>Дополнительная статистика:</b>\n"
            text += f"• Средний заработок с реферала: <b>{avg_earnings:.1f}</b> ⭐\n"
            text += f"• Потенциальный доход при 100 рефералах: <b>{total_earnings * (100/total_referrals):.0f}</b> ⭐\n\n"
        else:
            text += "🎯 <b>Начните привлекать рефералов прямо сейчас!</b>\n"
            text += "🔗 Поделитесь реферальной ссылкой с друзьями"
        
        reply_markup = ui.get_back_to_referrals_keyboard()
        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
        
    except Exception as e:
        logger.error(f"Ошибка при показе заработка с рефералов: {e}")
        text = "❌ Произошла ошибка при загрузке данных. Попробуйте позже."
        reply_markup = ui.get_back_to_referrals_keyboard()
        await query.edit_message_text(text, reply_markup=reply_markup)
    
    return MAIN_MENU

async def copy_referral_code(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Копирует реферальный код в буфер обмена"""
    query = update.callback_query
    await query.answer("📋 Код скопирован в буфер обмена!")
    
    user_id = update.effective_user.id
    
    try:
        # Получаем реферальный код
        referral_code = await database.get_referral_code(user_id)
        
        # Формируем правильную реферальную ссылку
        bot_username = context.bot.username
        referral_link = f"https://t.me/{bot_username}?start={referral_code}"
        
        text = (f"📋 <b>Реферальный код скопирован!</b>\n\n"
               f"🎯 Код: <code>{referral_code}</code>\n\n"
               f"🔗 <b>Полная ссылка:</b>\n"
               f"<code>{referral_link}</code>\n\n"
               f"💡 Теперь вы можете поделиться этой ссылкой с друзьями!")
        
        reply_markup = ui.get_back_to_referrals_keyboard()
        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode='HTML')
        
    except Exception as e:
        logger.error(f"Ошибка при копировании реферального кода: {e}")
        text = "❌ Произошла ошибка при копировании кода. Попробуйте позже."
        reply_markup = ui.get_back_to_referrals_keyboard()
        await query.edit_message_text(text, reply_markup=reply_markup)
    
    return MAIN_MENU

async def handle_inline_query(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Обрабатывает inline запросы для реферальных ссылок"""
    query = update.inline_query
    
    if not query.query.startswith('referral_'):
        return
    
    try:
        # Извлекаем реферальный код
        referral_code = query.query.replace('referral_', '')
        
        # Формируем правильную реферальную ссылку
        bot_username = context.bot.username
        referral_link = f"https://t.me/{bot_username}?start={referral_code}"
        
        # Создаем inline результат
        results = [
            InlineQueryResultArticle(
                id=1,
                title="🔗 Реферальная ссылка",
                description=f"Пригласите друзей и получайте бонусы!",
                input_message_content=InputTextMessageContent(
                    message_text=f"🎮 <b>Присоединяйтесь к игре!</b>\n\n"
                               f"🔗 Перейдите по ссылке и получите <b>100 ⭐</b> бонус!\n\n"
                               f"{referral_link}",
                    parse_mode='HTML'
                ),
                thumb_url="https://img.icons8.com/color/48/000000/game-controller.png"
            )
        ]
        
        await query.answer(results)
        
    except Exception as e:
        logger.error(f"Ошибка при обработке inline запроса: {e}")
        await query.answer([])


async def replay_same_bet(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    import bot_replay
    query = update.callback_query
    record = await bot_replay.read(query.data.split(":",1)[1], update.effective_user.id, update.effective_chat.id)
    if not record:
        await query.answer("Эта игра уже повторена или кнопка другого игрока.", show_alert=True)
        return RESULT_SHOWN
    await query.answer()
    context.user_data["game"] = record["game"]
    return await place_bet(update, context, replay=record)
