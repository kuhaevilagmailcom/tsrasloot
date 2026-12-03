import logging
import asyncio
import time
import re
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path
from functools import wraps

from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup, InputFile
from telegram.ext import ContextTypes, ConversationHandler
from telegram.error import BadRequest, Forbidden

import database
import ui
from config import ADMIN_IDS
from ui import get_admin_subscriptions_keyboard, get_admin_manage_admins_keyboard, get_admin_panel_keyboard

AWAIT_SUB_ID = 0

logger = logging.getLogger(__name__)


async def safe_send_message(update: Update, context: ContextTypes.DEFAULT_TYPE, text: str, reply_markup=None, parse_mode='HTML'):
    """Безопасно отправляет сообщение, обрабатывая ошибки с несуществующими сообщениями."""
    try:
        if update.callback_query:
            await update.callback_query.edit_message_text(text, reply_markup=reply_markup, parse_mode=parse_mode)
        elif update.message:
            await update.message.reply_html(text, reply_markup=reply_markup)
        else:
            # Если ни callback_query, ни message не доступны, отправляем новое сообщение
            if update.effective_chat:
                await context.bot.send_message(
                    chat_id=update.effective_chat.id,
                    text=text,
                    reply_markup=reply_markup,
                    parse_mode=parse_mode
                )
    except BadRequest as e:
        if "Message to be replied not found" in str(e) or "Message is not modified" in str(e):
            # Если сообщение не найдено или не изменено, отправляем новое
            try:
                if update.effective_chat:
                    await context.bot.send_message(
                        chat_id=update.effective_chat.id,
                        text=text,
                        reply_markup=reply_markup,
                        parse_mode=parse_mode
                    )
            except Exception as send_error:
                logger.error(f"Не удалось отправить сообщение: {send_error}")
        else:
            logger.error(f"Ошибка BadRequest при отправке сообщения: {e}")
    except Exception as e:
        logger.error(f"Неожиданная ошибка при отправке сообщения: {e}")


async def safe_edit_message(query, text: str, reply_markup=None, parse_mode='HTML'):
    """Безопасно редактирует сообщение, обрабатывая ошибки с несуществующими сообщениями."""
    try:
        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode=parse_mode)
    except BadRequest as e:
        if "Message to be replied not found" in str(e) or "Message is not modified" in str(e):
            # Если сообщение не найдено или не изменено, отправляем новое
            try:
                await query.message.reply_text(text, reply_markup=reply_markup, parse_mode=parse_mode)
            except Exception as reply_error:
                logger.error(f"Не удалось отправить ответ: {reply_error}")
        else:
            logger.error(f"Ошибка BadRequest при редактировании сообщения: {e}")
    except Exception as e:
        logger.error(f"Неожиданная ошибка при редактировании сообщения: {e}")


def admin_only(func):
    """Декоратор для проверки прав администратора."""
    @wraps(func)
    async def wrapped(update: Update, context: ContextTypes.DEFAULT_TYPE, *args, **kwargs):
        user_id = update.effective_user.id
        admins = await database.get_admins()
        
        # Супер-админ из config.py и админы из БД
        if user_id not in ADMIN_IDS and user_id not in admins:
            try:
                if update.callback_query:
                    await update.callback_query.answer("⛔️ У вас нет прав для этого действия.", show_alert=True)
                elif update.message:
                    await update.message.reply_text("⛔️ У вас нет прав для выполнения этой команды.")
            except BadRequest as e:
                if "Message to be replied not found" in str(e):
                    # Если сообщение не найдено, отправляем новое сообщение
                    try:
                        if update.effective_chat:
                            await context.bot.send_message(
                                chat_id=update.effective_chat.id,
                                text="⛔️ У вас нет прав для выполнения этой команды."
                            )
                    except Exception:
                        logger.warning(f"Не удалось отправить сообщение пользователю {user_id}")
                else:
                    logger.error(f"Ошибка при отправке сообщения: {e}")
            except Exception as e:
                logger.error(f"Неожиданная ошибка в admin_only: {e}")
            return
        return await func(update, context, *args, **kwargs)
    return wrapped


@admin_only
async def admin_panel(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Отображает главную панель администратора."""
    text = "🔧 <b>Админ-панель</b>\n\nВыберите действие для управления ботом:"
    keyboard = [
        [InlineKeyboardButton("Платежи, заявки и промокоды", callback_data="svc:admin")],
        [
            InlineKeyboardButton("👤 Управление пользователями", callback_data="admin_users"),
            InlineKeyboardButton("📊 Статистика сервера", callback_data="admin_stats")
        ],
        [
            InlineKeyboardButton("📢 Рассылка", callback_data="admin_broadcast"),
            InlineKeyboardButton("⭐ Выдать звёзды", callback_data="admin_quick_add")
        ],
        [
            InlineKeyboardButton("❌ Быстрое списание", callback_data="admin_quick_sub"),
            InlineKeyboardButton("📎 Обязательные подписки", callback_data="admin_subscriptions")
        ],
        [
            InlineKeyboardButton("👑 Управление админами", callback_data="admin_manage_admins"),
            InlineKeyboardButton("💾 Дамп базы данных", callback_data="admin_dump_db")
        ]
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)

    await safe_send_message(update, context, text, reply_markup)


async def admin_back_to_main(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Возвращает в главное меню админ-панели."""
    context.user_data.pop('admin_state', None)
    await admin_panel(update, context)


# --- Раздел управления пользователями ---
@admin_only
async def admin_users_menu(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Меню управления пользователями."""
    query = update.callback_query
    await query.answer()
    text = "👤 <b>Управление пользователями</b>\n\nВыберите действие:"
    keyboard = [
        [InlineKeyboardButton("🔍 Поиск пользователя", callback_data="admin_find_user")],
        [InlineKeyboardButton("💰 Изменить баланс", callback_data="admin_change_balance")],
        [InlineKeyboardButton("⬅️ Назад", callback_data="admin_back")]
    ]
    await safe_edit_message(query, text, InlineKeyboardMarkup(keyboard))

@admin_only
async def admin_find_user(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Запрашивает ID пользователя для поиска."""
    query = update.callback_query
    await query.answer()
    text = "🔍 <b>Поиск пользователя</b>\n\nВведите ID пользователя для поиска:"
    context.user_data['admin_state'] = 'waiting_find_user_id'
    keyboard = [[InlineKeyboardButton("⬅️ Назад", callback_data="admin_users")]]
    await safe_edit_message(query, text, InlineKeyboardMarkup(keyboard))

@admin_only
async def admin_change_balance(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Запрашивает ID пользователя и сумму для изменения баланса."""
    query = update.callback_query
    await query.answer()
    text = "💰 <b>Изменить баланс</b>\n\nВведите ID пользователя и сумму (например, `123456 1000` для пополнения или `123456 -500` для списания):"
    context.user_data['admin_state'] = 'waiting_change_balance'
    keyboard = [[InlineKeyboardButton("⬅️ Назад", callback_data="admin_users")]]
    await safe_edit_message(query, text, InlineKeyboardMarkup(keyboard))


# --- Раздел статистики ---
@admin_only
async def admin_stats_menu(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Показывает статистику сервера."""
    query = update.callback_query
    await query.answer()
    
    stats = await database.get_global_stats()
    
    if not stats or stats.get('total_users', 0) == 0:
        text = "📊 <b>Статистика сервера</b>\n\nСтатистика пока пуста."
    else:
        total_users = stats.get('total_users', 0)
        total_balance = stats.get('total_balance', 0)
        total_games = stats.get('total_games', 0)
        total_wager = stats.get('total_wager', 0)
        casino_profit = -stats.get('casino_profit', 0)

        avg_balance = (total_balance / total_users) if total_users > 0 else 0
        avg_games = (total_games / total_users) if total_users > 0 else 0
        
        profit_sign = "+" if casino_profit >= 0 else ""
        profit_emoji = "📈" if casino_profit >= 0 else "📉"
        
        text = (
            f"📊 <b>Статистика Сервера</b>\n\n"
            f"👥 Всего пользователей: <b>{total_users}</b>\n"
            f"🕹️ Всего сыграно игр: <b>{total_games}</b>\n"
            f"💸 Общий оборот: <b>{total_wager}</b> ⭐\n"
            f"🏦 Общий баланс: <b>{total_balance}</b> ⭐\n"
            f"{profit_emoji} Прибыль казино: <b>{profit_sign}{casino_profit}</b> ⭐\n\n"
            f"<b>Аналитика:</b>\n"
            f"💰 Средний баланс: <b>{avg_balance:.2f}</b> ⭐\n"
            f"🎮 Среднее кол-во игр: <b>{avg_games:.2f}</b>"
        )
    
    keyboard = [[InlineKeyboardButton("⬅️ Назад", callback_data="admin_back")]]
    await safe_edit_message(query, text, InlineKeyboardMarkup(keyboard))


# --- Раздел рассылки ---
@admin_only
async def admin_broadcast_menu(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Запускает режим ожидания сообщения для рассылки."""
    query = update.callback_query
    await query.answer()
    text = (
        "📢 <b>Рассылка сообщений</b>\n\n"
        "Отправьте боту сообщение (текст, фото, видео, документ) для рассылки всем пользователям. "
        "Для добавления кнопок-ссылок используйте синтаксис:\n`[Текст кнопки](https://example.com)`"
    )
    keyboard = [[InlineKeyboardButton("⬅️ Назад", callback_data="admin_back")]]
    context.user_data['admin_state'] = 'waiting_broadcast'
    await safe_edit_message(query, text, InlineKeyboardMarkup(keyboard))


# --- Управление админами ---
@admin_only
async def admin_manage_admins_menu(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Меню управления администраторами."""
    query = update.callback_query
    await query.answer()
    text = "👑 <b>Управление администраторами</b>\n\nВыберите действие:"
    keyboard = [
        [InlineKeyboardButton("➕ Добавить админа", callback_data="admin_add_admin")],
        [InlineKeyboardButton("➖ Удалить админа", callback_data="admin_remove_admin")],
        [InlineKeyboardButton("📋 Список админов", callback_data="admin_list_admins")],
        [InlineKeyboardButton("⬅️ Назад", callback_data="admin_back")]
    ]
    await safe_edit_message(query, text, InlineKeyboardMarkup(keyboard))

@admin_only
async def admin_add_admin_prompt(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Запрашивает ID для добавления админа."""
    query = update.callback_query
    await query.answer()
    text = "Введите User ID пользователя, которого хотите назначить администратором:"
    context.user_data['admin_state'] = 'waiting_add_admin_id'
    keyboard = [[InlineKeyboardButton("⬅️ Назад", callback_data="admin_manage_admins")]]
    await safe_edit_message(query, text, InlineKeyboardMarkup(keyboard))

@admin_only
async def admin_remove_admin_prompt(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Запрашивает ID для удаления админа."""
    query = update.callback_query
    await query.answer()
    text = "Введите User ID администратора, которого хотите удалить (кроме супер-админа):"
    context.user_data['admin_state'] = 'waiting_remove_admin_id'
    keyboard = [[InlineKeyboardButton("⬅️ Назад", callback_data="admin_manage_admins")]]
    await safe_edit_message(query, text, InlineKeyboardMarkup(keyboard))

@admin_only
async def admin_list_admins(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Показывает список администраторов."""
    query = update.callback_query
    await query.answer()
    admins = await database.get_admins()
    configured = ", ".join(map(str, sorted(ADMIN_IDS)))
    text = f"👑 <b>Администраторы из настроек:</b> <code>{configured}</code>\n\n"
    text += "<b>Список администраторов:</b>\n"
    if admins:
        for admin_id in admins:
            text += f"• <code>{admin_id}</code>\n"
    else:
        text += "Список пуст."
    keyboard = [[InlineKeyboardButton("⬅️ Назад", callback_data="admin_manage_admins")]]
    await safe_edit_message(query, text, InlineKeyboardMarkup(keyboard))

async def process_add_admin(update, context):
    """Обрабатывает добавление нового администратора."""
    try:
        user_id = int(update.message.text)
        if user_id in ADMIN_IDS:
            await safe_send_message(update, context, "❌ Нельзя добавить супер-администратора.")
            return
            
        admins = await database.get_admins()
        if user_id in admins:
            await safe_send_message(update, context, f"❌ Пользователь {user_id} уже является администратором.")
            return
            
        success = await database.add_admin(user_id, update.effective_user.id)
        if success:
            await safe_send_message(update, context, f"✅ Пользователь {user_id} успешно назначен администратором.")
        else:
            await safe_send_message(update, context, "❌ Произошла ошибка при добавлении администратора.")
            
        context.user_data.pop('admin_state', None)
        
    except ValueError:
        await safe_send_message(update, context, "❌ Неверный формат. Введите корректный числовой User ID.")

async def process_remove_admin(update, context):
    """Обрабатывает удаление администратора."""
    try:
        user_id = int(update.message.text)
        if user_id in ADMIN_IDS:
            await safe_send_message(update, context, "❌ Нельзя удалить супер-администратора.")
            return
            
        admins = await database.get_admins()
        if user_id not in admins:
            await safe_send_message(update, context, f"❌ Пользователь {user_id} не является администратором.")
            return
            
        success = await database.remove_admin(user_id)
        if success:
            await safe_send_message(update, context, f"✅ Администратор {user_id} успешно удален.")
        else:
            await safe_send_message(update, context, "❌ Произошла ошибка при удалении администратора.")
            
        context.user_data.pop('admin_state', None)
        
    except ValueError:
        await safe_send_message(update, context, "❌ Неверный формат. Введите корректный числовой User ID.")


# --- Дамп Базы Данных ---
@admin_only
async def admin_dump_db(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Отправляет файл базы данных."""
    query = update.callback_query
    if not update.effective_chat or update.effective_chat.type != "private":
        await query.answer("Резервная копия доступна только в личном чате.", show_alert=True)
        return
    await query.answer("Подготовка файла...", show_alert=False)
    try:
        with tempfile.TemporaryDirectory(prefix="lootstars-backup-") as directory:
            snapshot = Path(directory) / "snapshot.db"
            def create_snapshot():
                with closing(sqlite3.connect(Path(database.DB_NAME).resolve().as_uri() + "?mode=ro", uri=True)) as source:
                    with closing(sqlite3.connect(snapshot)) as destination:
                        source.backup(destination)
                        if destination.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                            raise RuntimeError("Backup integrity check failed")
            await asyncio.to_thread(create_snapshot)
            with snapshot.open("rb") as file:
                await context.bot.send_document(
                    chat_id=update.effective_chat.id,
                    document=InputFile(file, filename=f"backup_{int(time.time())}.db"),
                    caption=f"💾 Резервная копия базы данных\n🗓 {time.strftime('%Y-%m-%d %H:%M:%S')}"
                )
    except Exception as e:
        logger.error(f"Ошибка при создании дампа БД: {e}")
        try:
            await query.message.reply_text(f"❌ Ошибка при отправке файла: {e}")
        except Exception as reply_error:
            logger.error(f"Не удалось отправить сообщение об ошибке: {reply_error}")


# --- ОБРАБОТЧИК ТЕКСТА ---
@admin_only
async def handle_admin_text(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Обрабатывает текстовые сообщения от админа в зависимости от состояния."""
    state = context.user_data.get('admin_state')

    if state == 'waiting_broadcast':
        await process_broadcast(update, context)
    elif state == 'waiting_quick_add':
        await process_quick_add(update, context)
    elif state == 'waiting_quick_sub':
        await process_quick_sub(update, context)
    elif state == 'marking_subscription':
        await process_mark_subscription(update, context)
    elif state == 'waiting_add_admin_id':
        await process_add_admin(update, context)
    elif state == 'waiting_remove_admin_id':
        await process_remove_admin(update, context)
    elif state == 'adding_subscription':
        # This state is handled by a ConversationHandler, but we can add a fallback.
        await process_add_subscription(update, context)
    elif state == 'waiting_find_user_id':
        await process_find_user(update, context)
    elif state == 'waiting_change_balance':
        await process_change_balance(update, context)

# --- Вспомогательные функции-обработчики ---
async def process_broadcast(update, context):
    """Обрабатывает и выполняет рассылку."""
    await update.message.reply_text("⏳ Начинаю рассылку...", disable_notification=True)
    message = update.message
    text = message.text or message.caption or ""
    
    buttons = []
    lines = text.split('\n')
    cleaned_text_lines = []
    for line in lines:
        match = re.match(r'\[(.*?)\]\((.*?)\)', line)
        if match:
            buttons.append([InlineKeyboardButton(match.group(1), url=match.group(2))])
        else:
            cleaned_text_lines.append(line)
    final_text = "\n".join(cleaned_text_lines)
    reply_markup = InlineKeyboardMarkup(buttons) if buttons else None

    user_ids = await database.get_all_user_ids()
    tasks = []
    
    sender_map = {
        'photo': context.bot.send_photo,
        'video': context.bot.send_video,
        'document': context.bot.send_document,
    }

    if message.photo:
        file_id = message.photo[-1].file_id
        sender = sender_map['photo']
        tasks = [sender(uid, photo=file_id, caption=final_text, reply_markup=reply_markup, parse_mode='HTML') for uid in user_ids]
    elif message.video:
        file_id = message.video.file_id
        sender = sender_map['video']
        tasks = [sender(uid, video=file_id, caption=final_text, reply_markup=reply_markup, parse_mode='HTML') for uid in user_ids]
    elif message.document:
        file_id = message.document.file_id
        sender = sender_map['document']
        tasks = [sender(uid, document=file_id, caption=final_text, reply_markup=reply_markup, parse_mode='HTML') for uid in user_ids]
    else:
        tasks = [context.bot.send_message(uid, text=final_text, reply_markup=reply_markup, parse_mode='HTML') for uid in user_ids]

    results = await asyncio.gather(*tasks, return_exceptions=True)
    
    success_count = sum(1 for r in results if not isinstance(r, Exception))
    fail_count = len(user_ids) - success_count
    
    await update.message.reply_text(
        f"✅ Рассылка завершена.\n"
        f"Успешно: {success_count}\n"
        f"Неудачно: {fail_count}"
    )

async def process_quick_add(update, context):
    """Обрабатывает быстрое пополнение."""
    try:
        user_id, amount = map(int, update.message.text.split())
        user = await database.get_user(user_id)
        if not user:
            await update.message.reply_text(f"❌ Пользователь с ID {user_id} не найден.")
            return

        await database.update_user_balance(user_id, amount, relative=True)
        new_balance = await database.get_user_balance(user_id)
        await update.message.reply_text(f"✅ Баланс {user_id} пополнен на {amount}.\nНовый баланс: {new_balance} ⭐")
    except (ValueError, IndexError):
        await update.message.reply_text("❌ Неверный формат. Используйте: ID СУММА")

async def process_quick_sub(update, context):
    """Обрабатывает быстрое списание."""
    try:
        user_id, amount = map(int, update.message.text.split())
        user = await database.get_user(user_id)
        if not user:
            await update.message.reply_text(f"❌ Пользователь с ID {user_id} не найден.")
            return
            
        await database.update_user_balance(user_id, -amount, relative=True)
        new_balance = await database.get_user_balance(user_id)
        await update.message.reply_text(f"✅ С баланса {user_id} списано {amount}.\nНовый баланс: {new_balance} ⭐")
    except (ValueError, IndexError):
        await update.message.reply_text("❌ Неверный формат. Используйте: ID СУММА")

@admin_only
async def process_add_subscription(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Обрабатывает ввод ID или username канала для добавления в ОП."""
    text = update.message.text.strip()
    chat_id = text

    try:
        # Получаем информацию о чате/канале
        chat = await context.bot.get_chat(chat_id)
        
        # Создаем новую вечную ссылку-приглашение
        invite_link = await context.bot.create_chat_invite_link(chat.id)
        
        # Сохраняем всю информацию в базу данных
        success = await database.add_required_subscription(
            chat_id=str(chat.id),
            chat_title=chat.title,
            chat_type=chat.type,
            chat_username=chat.username,
            invite_link=invite_link.invite_link
        )

        if success:
            await update.message.reply_text(
                f"✅ Канал/чат '{chat.title}' успешно добавлен в список обязательных подписок.",
                reply_markup=get_admin_subscriptions_keyboard()
            )
        else:
            await update.message.reply_text(
                "❌ Произошла ошибка при добавлении подписки в базу данных.",
                reply_markup=get_admin_subscriptions_keyboard()
            )

    except (BadRequest, Forbidden) as e:
        await update.message.reply_text(
            f"❌ Ошибка: Не удалось найти канал/чат '{text}'.\n"
            f"Убедитесь, что ID/username верный и бот является администратором в этом чате с правом приглашать пользователей.",
            reply_markup=get_admin_subscriptions_keyboard()
        )
    except Exception as e:
        logger.error(f"Неожиданная ошибка при добавлении подписки: {e}")
        await safe_send_message(update, context, "❌ Произошла непредвиденная ошибка.")
        
    return ConversationHandler.END

async def process_mark_subscription(update, context):
    """Обрабатывает отметку пользователя как подписанного."""
    try:
        user_id = int(update.message.text)
        chat_id = context.user_data.get('chat_id_for_marking') # Изменено
        if not chat_id:
            await safe_send_message(update, context, "❌ Ошибка: ID чата не найден.")
            return

        subs = await database.get_required_subscriptions()
        target_sub = next((s for s in subs if s['chat_id'] == chat_id), None)
        
        if not target_sub:
            await safe_send_message(update, context, "❌ Ошибка: Подписка не найдена в базе.")
            return

        await database.mark_user_subscribed_to_chat(user_id, target_sub['chat_id'])
        await safe_send_message(update, context, f"✅ Пользователь {user_id} отмечен как подписанный на {target_sub['chat_title']}.")
        context.user_data.pop('admin_state', None)
        context.user_data.pop('chat_id_for_marking', None)

    except ValueError:
        await safe_send_message(update, context, "❌ Неверный формат. Введите корректный числовой User ID.")

async def process_find_user(update, context):
    """Обрабатывает поиск пользователя по ID."""
    try:
        user_id = int(update.message.text)
        user = await database.get_user(user_id)
        if not user:
            await safe_send_message(update, context, f"❌ Пользователь с ID {user_id} не найден.")
            return
        
        balance = await database.get_user_balance(user_id)
        stats = await database.get_user_stats(user_id)
        
        text = (
            f"👤 <b>Информация о пользователе</b>\n\n"
            f"🆔 ID: <code>{user_id}</code>\n"
            f"💰 Баланс: <b>{balance}</b> ⭐\n"
            f"🎮 Игр сыграно: <b>{stats.get('games_played', 0)}</b>\n"
            f"🏆 Побед: <b>{stats.get('wins', 0)}</b>\n"
            f"📅 Дата регистрации: <b>{user.get('registration_date', 'Неизвестно')}</b>"
        )
        
        keyboard = [[InlineKeyboardButton("⬅️ Назад", callback_data="admin_users")]]
        await safe_send_message(update, context, text, InlineKeyboardMarkup(keyboard))
        context.user_data.pop('admin_state', None)

    except ValueError:
        await safe_send_message(update, context, "❌ Неверный формат. Введите корректный числовой User ID.")

async def process_change_balance(update, context):
    """Обрабатывает изменение баланса пользователя."""
    try:
        parts = update.message.text.split()
        if len(parts) != 2:
            await safe_send_message(update, context, "❌ Неверный формат. Используйте: ID СУММА")
            return
            
        user_id, amount = int(parts[0]), int(parts[1])
        user = await database.get_user(user_id)
        if not user:
            await safe_send_message(update, context, f"❌ Пользователь с ID {user_id} не найден.")
            return

        await database.update_user_balance(user_id, amount, relative=True)
        new_balance = await database.get_user_balance(user_id)
        
        action = "пополнен" if amount > 0 else "списан"
        abs_amount = abs(amount)
        
        await safe_send_message(update, context, 
            f"✅ Баланс пользователя {user_id} {action} на {abs_amount} ⭐.\n"
            f"Новый баланс: {new_balance} ⭐")
        context.user_data.pop('admin_state', None)

    except (ValueError, IndexError):
        await safe_send_message(update, context, "❌ Неверный формат. Используйте: ID СУММА")


# --- Восстановленные функции-заглушки ---
@admin_only
async def admin_quick_add_menu(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    text = "💰 <b>Быстрое пополнение</b>\n\nВведите ID пользователя и сумму (например, `123456 1000`):"
    context.user_data['admin_state'] = 'waiting_quick_add'
    keyboard = [[InlineKeyboardButton("⬅️ Назад", callback_data="admin_back")]]
    await safe_edit_message(query, text, InlineKeyboardMarkup(keyboard))

@admin_only
async def admin_quick_sub_menu(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    text = "❌ <b>Быстрое списание</b>\n\nВведите ID пользователя и сумму (например, `123456 500`):"
    context.user_data['admin_state'] = 'waiting_quick_sub'
    keyboard = [[InlineKeyboardButton("⬅️ Назад", callback_data="admin_back")]]
    await safe_edit_message(query, text, InlineKeyboardMarkup(keyboard))

@admin_only
async def admin_subscriptions_menu(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    subs = await database.get_required_subscriptions()
    text = "📎 <b>Обязательные подписки</b>\n\n"
    if subs:
        text += "Текущие подписки:\n"
        for sub in subs:
            text += f"- {sub['chat_title']} (<code>{sub['chat_id']}</code>)\n"
    else:
        text += "Обязательных подписок нет."
    
    keyboard = [
        [InlineKeyboardButton("➕ Добавить", callback_data="admin_add_subscription")],
        [InlineKeyboardButton("➖ Удалить", callback_data="admin_remove_subscription")],
        [InlineKeyboardButton("✅ Отметить вручную", callback_data="admin_mark_subscription")],
        [InlineKeyboardButton("⬅️ Назад", callback_data="admin_back")]
    ]
    await safe_edit_message(query, text, InlineKeyboardMarkup(keyboard))

@admin_only
async def admin_add_subscription_menu(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Меню для добавления обязательной подписки. Entry point for ConversationHandler."""
    query = update.callback_query
    await query.answer()

    text = (
        "➕ <b>Добавить подписку</b>\n\n"
        "Отправьте ID канала/чата (например, `-100123456789`) или его юзернейм (например, `@channel_name`).\n\n"
        "<b>Важно:</b> бот должен быть добавлен в этот чат/канал как администратор с правом приглашать пользователей."
    )
    
    keyboard = [[InlineKeyboardButton("⬅️ Назад", callback_data="admin_subscriptions")]]
    reply_markup = InlineKeyboardMarkup(keyboard)
    
    await safe_edit_message(query, text, reply_markup)
    
    context.user_data['admin_state'] = 'adding_subscription'
    return AWAIT_SUB_ID

@admin_only
async def back_to_subscriptions_menu(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    """Возвращает в меню подписок и завершает диалог."""
    query = update.callback_query
    await query.answer()
    await admin_subscriptions_menu(update, context)
    return ConversationHandler.END

@admin_only
async def admin_remove_subscription_menu(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    subs = await database.get_required_subscriptions()
    if not subs:
        await query.answer("❌ Нет подписок для удаления.", show_alert=True)
        return
        
    keyboard = []
    for sub in subs:
        keyboard.append([InlineKeyboardButton(f"❌ {sub['chat_title']}", callback_data=f"admin_delete_sub_{sub['chat_id']}")])
    keyboard.append([InlineKeyboardButton("⬅️ Назад", callback_data="admin_subscriptions")])
    
    await safe_edit_message(query, "➖ <b>Удалить подписку</b>\n\nВыберите, какую подписку удалить:", InlineKeyboardMarkup(keyboard))

@admin_only
async def admin_delete_subscription(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    chat_id = query.data.split('_')[-1] # chat_id теперь строка
    await database.remove_required_subscription(chat_id)
    await query.answer("✅ Подписка удалена.", show_alert=True)
    await admin_subscriptions_menu(update, context)

@admin_only
async def admin_mark_subscription_menu(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    subs = await database.get_required_subscriptions()
    if not subs:
        await query.answer("❌ Нет подписок для отметки.", show_alert=True)
        return

    keyboard = []
    for sub in subs:
        keyboard.append([InlineKeyboardButton(sub['chat_title'], callback_data=f"admin_mark_sub_{sub['chat_id']}")])
    keyboard.append([InlineKeyboardButton("⬅️ Назад", callback_data="admin_subscriptions")])
    
    await safe_edit_message(query, "✅ <b>Отметить подписку</b>\n\nСначала выберите канал:", InlineKeyboardMarkup(keyboard))

@admin_only
async def admin_mark_user_subscribed(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    chat_id = query.data.split('_')[-1]
    context.user_data['chat_id_for_marking'] = chat_id
    context.user_data['admin_state'] = 'marking_subscription'
    await query.answer()
    await safe_edit_message(query, "Теперь введите ID пользователя, которого нужно отметить как подписанного.")


async def handle_admin_text(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Обрабатывает текстовые сообщения от администраторов."""
    if not update.message:
        return
        
    user_id = update.effective_user.id
    admins = await database.get_admins()
    
    # Проверяем права администратора
    if user_id not in ADMIN_IDS and user_id not in admins:
        return  # Игнорируем сообщения от не-админов
    
    admin_state = context.user_data.get('admin_state')
    
    if admin_state == 'waiting_find_user_id':
        await handle_find_user(update, context)
    elif admin_state == 'waiting_change_balance':
        await handle_change_balance(update, context)
    elif admin_state == 'waiting_quick_add':
        await handle_quick_add(update, context)
    elif admin_state == 'waiting_quick_sub':
        await handle_quick_sub(update, context)
    elif admin_state == 'waiting_add_admin_id':
        await process_add_admin(update, context)
    elif admin_state == 'waiting_remove_admin_id':
        await process_remove_admin(update, context)
    elif admin_state == 'adding_subscription':
        await process_add_subscription(update, context)
    elif admin_state == 'marking_subscription':
        await handle_mark_subscription(update, context)
    elif admin_state == 'waiting_broadcast':
        await handle_broadcast(update, context)


async def handle_find_user(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Обрабатывает поиск пользователя по ID."""
    try:
        user_id = int(update.message.text)
        user = await database.get_user(user_id)
        
        if user:
            text = (
                f"👤 <b>Пользователь найден</b>\n\n"
                f"ID: <code>{user['user_id']}</code>\n"
                f"Никнейм: {user.get('nickname', 'Не установлен')}\n"
                f"Баланс: {user['balance']} ⭐\n"
                f"Игр сыграно: {user['games_played']}\n"
                f"Дата регистрации: {user['registration_date']}"
            )
        else:
            text = f"❌ Пользователь с ID {user_id} не найден."
        
        await safe_send_message(update, context, text)
        context.user_data.pop('admin_state', None)
        
    except ValueError:
        await safe_send_message(update, context, "❌ Неверный формат. Введите корректный числовой User ID.")


@admin_only
async def grant_stars(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await handle_change_balance(update, context, args=context.args or [], direction=1)


async def handle_change_balance(update: Update, context: ContextTypes.DEFAULT_TYPE, *, args=None, direction=0):
    """Обрабатывает изменение баланса пользователя."""
    try:
        if update.effective_chat.type != "private":
            await update.message.reply_text("Менять баланс можно только в личном чате с ботом.")
            return
        parts = update.message.text.split() if args is None else args
        if len(parts) != 2:
            await safe_send_message(update, context, "❌ Неверный формат. Используйте: ID СУММА")
            return
            
        user_id = int(parts[0])
        amount = int(parts[1])
        if not 0 < user_id < 2**63 or not 1 <= abs(amount) <= 1_000_000 or (direction and amount < 0):
            raise ValueError()
        if direction == -1:
            amount = -amount
        
        user = await database.get_user(user_id)
        if not user:
            await safe_send_message(update, context, f"❌ Пользователь с ID {user_id} не найден.")
            return
            
        new_balance = await database.admin_adjust_balance(update.effective_user.id, user_id, amount, update.update_id)
        if new_balance is not None:
            action = "пополнен" if amount > 0 else "списан"
            await safe_send_message(update, context, 
                f"✅ Баланс пользователя {user_id} {action} на {abs(amount)} ⭐.\n"
                f"Новый баланс: {new_balance} ⭐")
        else:
            await safe_send_message(update, context, "❌ Не удалось изменить баланс. Проверьте сумму и доступный остаток.")
            
        context.user_data.pop('admin_state', None)
        
    except ValueError:
        await safe_send_message(update, context, "❌ Укажите Telegram ID и сумму до 1 000 000 звёзд.")


async def handle_quick_add(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Обрабатывает быстрое пополнение баланса."""
    await handle_change_balance(update, context, direction=1)


async def handle_quick_sub(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Обрабатывает быстрое списание баланса."""
    await handle_change_balance(update, context, direction=-1)


async def handle_broadcast(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Обрабатывает рассылку сообщений."""
    try:
        message_text = update.message.text
        users = await database.get_all_users()
        
        success_count = 0
        failed_count = 0
        
        for user in users:
            try:
                await context.bot.send_message(
                    chat_id=user['user_id'],
                    text=message_text,
                    parse_mode='HTML'
                )
                success_count += 1
            except Exception as e:
                failed_count += 1
                logger.warning(f"Не удалось отправить сообщение пользователю {user['user_id']}: {e}")
        
        result_text = (
            f"📢 <b>Рассылка завершена</b>\n\n"
            f"✅ Успешно отправлено: {success_count}\n"
            f"❌ Ошибок: {failed_count}"
        )
        
        await safe_send_message(update, context, result_text)
        context.user_data.pop('admin_state', None)
        
    except Exception as e:
        logger.error(f"Ошибка при рассылке: {e}")
        await safe_send_message(update, context, f"❌ Ошибка при рассылке: {e}")


async def process_add_subscription(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Обрабатывает добавление обязательной подписки."""
    try:
        chat_input = update.message.text.strip()
        
        # Определяем chat_id
        if chat_input.startswith('@'):
            # Это юзернейм
            chat_id = chat_input
        else:
            # Это числовой ID
            try:
                chat_id = int(chat_input)
            except ValueError:
                await safe_send_message(update, context, "❌ Неверный формат. Введите корректный ID канала или юзернейм.")
                return
        
        # Добавляем подписку
        success = await database.add_required_subscription(chat_id, "Канал")
        if success:
            await safe_send_message(update, context, f"✅ Подписка на {chat_input} успешно добавлена.")
        else:
            await safe_send_message(update, context, "❌ Ошибка при добавлении подписки.")
            
        context.user_data.pop('admin_state', None)
        
    except Exception as e:
        logger.error(f"Ошибка при добавлении подписки: {e}")
        await safe_send_message(update, context, f"❌ Ошибка при добавлении подписки: {e}")


async def handle_mark_subscription(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Обрабатывает отметку пользователя как подписанного."""
    try:
        user_id = int(update.message.text)
        chat_id = context.user_data.get('chat_id_for_marking')
        
        if not chat_id:
            await safe_send_message(update, context, "❌ Ошибка: не выбран канал для отметки.")
            return
            
        success = await database.mark_user_subscribed(user_id, chat_id)
        if success:
            await safe_send_message(update, context, f"✅ Пользователь {user_id} отмечен как подписанный на канал {chat_id}.")
        else:
            await safe_send_message(update, context, "❌ Ошибка при отметке подписки.")
            
        context.user_data.pop('admin_state', None)
        context.user_data.pop('chat_id_for_marking', None)
        
    except ValueError:
        await safe_send_message(update, context, "❌ Неверный формат. Введите корректный числовой User ID.")
