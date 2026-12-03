import logging
import os
import secrets
from telegram import Update, LabeledPrice, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import ContextTypes, ConversationHandler
import database
from ui import get_deposit_options_keyboard, get_back_to_menu_keyboard_nested

logger = logging.getLogger(__name__)

CHOOSE_AMOUNT, CUSTOM_AMOUNT, LINK_SENT = range(3)

def deposits_enabled():
    return os.getenv("ADVANCE_ENABLE_REAL_DEPOSITS", "1") == "1"

async def balance_command(update, context):
    amount = await database.get_user_balance(update.effective_user.id)
    await update.effective_message.reply_text(
        f"Игровой баланс: {amount} ⭐",
        reply_markup=InlineKeyboardMarkup([[InlineKeyboardButton("Пополнить", callback_data="deposit")]]),
    )

async def deposit_start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    query = update.callback_query
    text = "Выберите или введите сумму для пополнения баланса звёздами ⭐"
    if not deposits_enabled():
        text = "Пополнение временно отключено."
    keyboard = get_deposit_options_keyboard() if deposits_enabled() else None
    if query:
        await query.answer()
        await query.edit_message_text(text, reply_markup=keyboard)
    else:
        await update.effective_message.reply_text(text, reply_markup=keyboard)
    if not deposits_enabled():
        return ConversationHandler.END
    return CHOOSE_AMOUNT

async def select_deposit_amount(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    query = update.callback_query
    await query.answer()
    amount_str = query.data.split('_')[1]

    if amount_str == 'custom':
        await query.edit_message_text("Введите сумму пополнения в звездах (например, 150, мин. 1, макс. 10000):")
        return CUSTOM_AMOUNT
    if not amount_str.isdecimal() or not 1 <= int(amount_str) <= 10000:
        await query.edit_message_text("Выберите сумму от 1 до 10000 звёзд.")
        return ConversationHandler.END
    return await create_and_send_payment_link(update, context, int(amount_str))

async def process_custom_amount(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    try:
        amount = int(update.message.text)
        if not (1 <= amount <= 10000):
            await update.message.reply_text("Неверная сумма. Введите число от 1 до 10000.", reply_markup=get_back_to_menu_keyboard_nested())
            return CUSTOM_AMOUNT
    except (ValueError, TypeError):
        await update.message.reply_text("Пожалуйста, введите числовое значение.", reply_markup=get_back_to_menu_keyboard_nested())
        return CUSTOM_AMOUNT
    
    return await create_and_send_payment_link(update, context, amount)

async def create_and_send_payment_link(update: Update, context: ContextTypes.DEFAULT_TYPE, amount: int) -> int:
    if not deposits_enabled() or update.effective_chat.type != "private":
        await update.effective_message.reply_text("Пополнение доступно в личном чате с ботом при включённой оплате.")
        return ConversationHandler.END
    title = "Пополнение баланса LOOT STARS"
    description = f"Пополнение вашего игрового счета на {amount} ⭐"
    
    payload = f"deposit-{secrets.token_urlsafe(24)}"
    
    currency = "XTR"
    prices = [LabeledPrice("Игровые звезды", amount)]

    try:
        await database.add_user_if_not_exists(update.effective_user.id, update.effective_user.username)
        await database.create_deposit_order(payload, update.effective_user.id, amount)
        # Создаем инвойс напрямую в чате
        await context.bot.send_invoice(
            chat_id=update.effective_chat.id,
            title=title,
            description=description,
            payload=payload,
            provider_token="",  # Пустой токен для Telegram Stars
            currency=currency,
            prices=prices
        )
        
        # Возвращаемся в меню после отправки инвойса
        return ConversationHandler.END
        
    except Exception as e:
        logger.error(f"Ошибка при создании инвойса: {e}")
        text = "Не удалось создать счет для оплаты. Пожалуйста, попробуйте позже."
        keyboard = InlineKeyboardMarkup([
            [InlineKeyboardButton("⬅️ Назад в меню", callback_data="main_menu_from_nested")]
        ])
        
        if update.callback_query:
            await update.callback_query.edit_message_text(text, reply_markup=keyboard, parse_mode='HTML')
        else:
            await context.bot.send_message(update.effective_chat.id, text, reply_markup=keyboard, parse_mode='HTML')
    
    return ConversationHandler.END

async def precheckout_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.pre_checkout_query
    if not deposits_enabled() or not await database.valid_deposit_order(query.invoice_payload, query.from_user.id, query.total_amount, query.currency):
        await query.answer(ok=False, error_message="Что-то пошло не так...")
    else:
        await query.answer(ok=True)
        logger.info(f"Подтвержден pre-checkout для пользователя {query.from_user.id}")

async def successful_payment_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user = update.effective_user
    payment = update.message.successful_payment
    amount = payment.total_amount
    
    credited = await database.credit_deposit(payment.invoice_payload, user.id, amount, payment.currency, payment.telegram_payment_charge_id)
    if not credited:
        logger.warning('Payment not credited (duplicate or invalid): user=%s', user.id)
        return
    new_balance = await database.get_user_balance(user.id)
    
    logger.info(f"Пользователь {user.id} успешно пополнил баланс на {amount} ⭐.")
    if not update.effective_chat or update.effective_chat.type != 'private':
        return
    await context.bot.send_message(
        chat_id=user.id,
        text=f"✅ Оплата прошла успешно!\n\nНа ваш счет зачислено: <b>{amount}</b> ⭐\nВаш новый баланс: <b>{new_balance}</b> ⭐",
        parse_mode='HTML'
    )

async def deposit_from_account(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обработчик для депозита с аккаунта (внутренний перевод)"""
    query = update.callback_query
    await query.answer()
    
    # Здесь можно добавить логику для внутреннего перевода
    # Пока что просто возвращаем в основное меню
    await query.edit_message_text(
        text="Функция депозита с аккаунта временно недоступна. Пожалуйста, используйте стандартные способы пополнения.",
        reply_markup=get_back_to_menu_keyboard_nested()
    )
    
    return ConversationHandler.END
