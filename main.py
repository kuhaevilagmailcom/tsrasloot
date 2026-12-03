import logging
import os
import asyncio
from telegram import BotCommand, Update
from telegram.error import Forbidden, BadRequest, Conflict
from telegram.ext import (
    Application,
    CommandHandler,
    CallbackQueryHandler,
    ConversationHandler,
    MessageHandler,
    PreCheckoutQueryHandler,
    InlineQueryHandler,
    filters,
    ContextTypes,
    Defaults,
)
from telegram.constants import ParseMode

import re
import asyncio
from datetime import datetime, timedelta

from config import LOOT_CLOSED_TEST, TELEGRAM_TOKEN
import database
import handlers
import payments
import admin
from admin import AWAIT_SUB_ID # Импортируем состояние

logging.basicConfig(
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s", level=logging.INFO
)
logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger(__name__)

async def post_init(application: Application) -> None:
    await database.init_db()
    import webapp
    await webapp.start(application)
    import bot_views, bot_icons, bot_sessions
    bot_views.init()
    bot_sessions.init()
    await bot_icons.load(application.bot)
    from pathlib import Path
    import backups
    backup_dir = os.getenv("BACKUP_DIR") or str(Path(database.DB_NAME).resolve().parent / "backups")
    os.environ["BACKUP_DIR"] = backup_dir
    logger.info("SQLite ledger: %s; backups: %s", Path(database.DB_NAME).resolve(), backup_dir)
    application.bot_data["backup_task"] = asyncio.create_task(backups.scheduled())
    logger.info("База данных успешно инициализирована.")
    
    # Устанавливаем команды меню
    commands = [
        BotCommand("start", "🚀 Запустить/перезапустить бота"),
        BotCommand("top", "🏆 Посмотреть топ игроков"),
        BotCommand("set_nickname", "👤 Установить/изменить никнейм"),
        BotCommand("admin", "🔧 Админ-панель"),
    ]
    await application.bot.set_my_commands(commands)
    
    # Запускаем планировщик для ежедневных уведомлений о бонусе
    asyncio.create_task(schedule_daily_bonus_reminders(application))
    logger.info("Планировщик ежедневных уведомлений о бонусе запущен")


async def schedule_daily_bonus_reminders(application: Application):
    """Планировщик для отправки уведомлений о ежедневном бонусе каждые 24 часа"""
    while True:
        try:
            # Ждем до следующего дня в 12:00
            now = datetime.now()
            next_run = now.replace(hour=12, minute=0, second=0, microsecond=0)
            if next_run <= now:
                next_run += timedelta(days=1)
            
            # Вычисляем время ожидания
            wait_seconds = (next_run - now).total_seconds()
            logger.info(f"Следующее уведомление о бонусе в {next_run.strftime('%Y-%m-%d %H:%M:%S')}")
            
            # Ждем до следующего запуска
            await asyncio.sleep(wait_seconds)
            
            # Отправляем уведомления
            await handlers.send_daily_bonus_reminder(application.context)
            logger.info("Ежедневные уведомления о бонусе отправлены")
            
        except Exception as e:
            logger.error(f"Ошибка в планировщике уведомлений о бонусе: {e}")
            # Ждем 1 час перед повторной попыткой
            await asyncio.sleep(3600)


async def error_handler(update: object, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Log Errors caused by Updates."""
    error = context.error
    
    # Обрабатываем ошибку "bot was blocked by the user" отдельно
    if hasattr(error, '__class__') and error.__class__.__name__ == 'Forbidden':
        if "bot was blocked by the user" in str(error):
            if update and hasattr(update, 'effective_user'):
                user_id = update.effective_user.id
                logger.warning(f"Пользователь {user_id} заблокировал бота - ошибка проигнорирована")
            else:
                logger.warning("Бот заблокирован пользователем - ошибка проигнорирована")
            return  # Не логируем как ошибку
    
    # Обрабатываем ошибку "Message to be replied not found"
    if hasattr(error, '__class__') and error.__class__.__name__ == 'BadRequest':
        if "Message to be replied not found" in str(error):
            logger.warning("Сообщение для ответа не найдено - ошибка проигнорирована")
            return  # Не логируем как критическую ошибку
    
    # Обрабатываем ошибку "Conflict: terminated by other getUpdates request"
    if hasattr(error, '__class__') and error.__class__.__name__ == 'Conflict':
        if "terminated by other getUpdates request" in str(error):
            logger.warning("Обнаружен конфликт getUpdates - возможно, запущено несколько экземпляров бота")
            return  # Не логируем как критическую ошибку
    
    # Логируем все остальные ошибки
    logger.error("An error occurred: %s", error, exc_info=True)


def main() -> None:
    """Запускает бота."""
    if LOOT_CLOSED_TEST:
        from closed_test import run
        run()
        return
    # Создаем приложение и устанавливаем тайм-ауты
    from premium_bot import PremiumBot
    from telegram.request import HTTPXRequest
    import webapp
    bot = PremiumBot(
        TELEGRAM_TOKEN,
        defaults=Defaults(parse_mode=ParseMode.HTML),
        request=HTTPXRequest(read_timeout=30,write_timeout=30,connect_timeout=30),
        get_updates_request=HTTPXRequest(read_timeout=30,write_timeout=30,connect_timeout=30),
    )
    builder = Application.builder().bot(bot).post_init(post_init).post_shutdown(webapp.stop)

    application = builder.build()
    import service_bot
    service_bot.install(application)
    import advance
    application.add_handler(CommandHandler("sendgift", advance.gift_command), group=-1)

    # Добавляем глобальный обработчик ошибок
    application.add_error_handler(error_handler)

    deposit_handler = ConversationHandler(
        entry_points=[CommandHandler('deposit', payments.deposit_start, filters=filters.ChatType.PRIVATE),
                      CallbackQueryHandler(payments.deposit_start, pattern='^deposit$')],
        states={
            payments.CHOOSE_AMOUNT: [
                CallbackQueryHandler(payments.deposit_from_account, pattern='^deposit_from_account$'),
                CallbackQueryHandler(payments.select_deposit_amount, pattern='^deposit_(custom|[0-9]+)$'),
                CallbackQueryHandler(payments.select_deposit_amount, pattern='^transfer_'),
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$')
            ],
            payments.CUSTOM_AMOUNT: [
                MessageHandler(filters.TEXT & ~filters.COMMAND, payments.process_custom_amount),
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$')
            ]
        },
        fallbacks=[CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$')],
        per_user=True,
        per_chat=False,  # Не отслеживаем каждый чат отдельно
        per_message=False
    )
    application.add_handler(deposit_handler)

    # Основной ConversationHandler для всех функций
    main_handler = ConversationHandler(
        entry_points=[
            CommandHandler("start", handlers.start),
            CallbackQueryHandler(handlers.play_game, pattern='^play$'),
            CallbackQueryHandler(handlers.balance, pattern='^balance$'),
            CallbackQueryHandler(handlers.show_stats, pattern='^stats$'),
            CallbackQueryHandler(handlers.rules, pattern='^rules$'),
            CallbackQueryHandler(handlers.show_my_stats, pattern='^my_stats$'),
            CallbackQueryHandler(handlers.show_achievements, pattern='^achievements$'),
            CallbackQueryHandler(handlers.show_bonuses, pattern='^bonuses$'),
            CallbackQueryHandler(handlers.show_win_chances, pattern='^win_chances$'),
            CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
        ],
        states={
            handlers.MAIN_MENU: [
                CommandHandler("start", handlers.start),  # Команда /start работает из главного меню
                CallbackQueryHandler(handlers.play_game, pattern='^play$'),
                CallbackQueryHandler(handlers.balance, pattern='^balance$'),
                CallbackQueryHandler(handlers.show_stats, pattern='^stats$'),
                CallbackQueryHandler(handlers.rules, pattern='^rules$'),
                CallbackQueryHandler(handlers.show_my_stats, pattern='^my_stats$'),
                CallbackQueryHandler(handlers.show_achievements, pattern='^achievements$'),
                CallbackQueryHandler(handlers.show_bonuses, pattern='^bonuses$'),
                CallbackQueryHandler(handlers.show_referrals_menu, pattern='^referrals$'),
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
            ],
            handlers.GAME_CHOICE: [
                CommandHandler("start", handlers.start),  # Команда /start работает из выбора игры
                CallbackQueryHandler(handlers.choose_game, pattern='^game_'),
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
            ],
            handlers.BET_PLACEMENT: [
                CommandHandler("start", handlers.start),  # Команда /start работает из размещения ставки
                MessageHandler(filters.TEXT & ~filters.COMMAND, handlers.place_bet),
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
            ],
            handlers.RESULT_SHOWN: [
                CommandHandler("start", handlers.start),  # Команда /start работает из показа результата
                CallbackQueryHandler(handlers.replay_same_bet, pattern='^replay:[0-9a-f]{24}$'),
                CallbackQueryHandler(handlers.play_again, pattern='^play_again$'),
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
            ],
            handlers.WITHDRAW_AMOUNT: [
                CommandHandler("start", handlers.start),  # Команда /start работает из ввода суммы вывода
                MessageHandler(filters.TEXT & ~filters.COMMAND, handlers.process_withdrawal_amount),
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
            ],
            handlers.REQUEST_SENT: [
                CommandHandler("start", handlers.start),  # Команда /start работает из состояния отправки запроса
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
            ],
            handlers.SETTING_NICKNAME: [
                CommandHandler("start", handlers.start),  # Команда /start работает из установки никнейма
                MessageHandler(filters.TEXT & ~filters.COMMAND, handlers.save_nickname),
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
            ],
            handlers.NICKNAME_SET: [
                CommandHandler("start", handlers.start),  # Команда /start работает из состояния установленного никнейма
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
            ],
            handlers.DUEL_CHALLENGE: [
                CommandHandler("start", handlers.start),  # Команда /start работает из вызова на дуэль
                MessageHandler(filters.TEXT & ~filters.COMMAND, handlers.process_duel_challenge),
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
            ],
            handlers.DUEL_ACCEPT: [
                CommandHandler("start", handlers.start),  # Команда /start работает из принятия дуэли
                CallbackQueryHandler(handlers.handle_duel_response, pattern='^(accept|decline)_duel_'),
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
            ],
            handlers.BONUS_MENU: [
                CommandHandler("start", handlers.start),  # Команда /start работает из меню бонусов
                CallbackQueryHandler(handlers.claim_daily_bonus_handler, pattern='^daily_bonus$'),
                CallbackQueryHandler(handlers.welcome_bonus_handler, pattern='^welcome_bonus$'),
                CallbackQueryHandler(handlers.vip_bonuses_handler, pattern='^vip_bonuses$'),
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
            ],
            handlers.DUEL_CHOICE: [
                CommandHandler("start", handlers.start),  # Команда /start работает из выбора дуэли
                CallbackQueryHandler(handlers.handle_duel_choice, pattern='^duel_choice_'),
                CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
            ],
        },
        fallbacks=[
            CommandHandler("start", handlers.start),  # Команда /start работает из любого состояния
            CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'),
        ],
        per_user=True,  # Правильная настройка для работы с пользователями
        per_chat=False,  # Не отслеживаем каждый чат отдельно
        per_message=False,  # Не отслеживаем каждое сообщение отдельно
        name="main_conversation",
        persistent=False
    )

    # Отдельный ConversationHandler для команды set_nickname
    nickname_conv_handler = ConversationHandler(
        entry_points=[CommandHandler("set_nickname", handlers.request_nickname_from_command)],
        states={
            handlers.SETTING_NICKNAME: [MessageHandler(filters.TEXT & ~filters.COMMAND, handlers.save_nickname_from_command)],
        },
        fallbacks=[CommandHandler("cancel", handlers.cancel)],
        per_user=True,
        per_chat=False,  # Не отслеживаем каждый чат отдельно
        per_message=False  # Не отслеживаем каждое сообщение отдельно
    )

    # Добавляем основные обработчики
    application.add_handler(main_handler)
    application.add_handler(nickname_conv_handler)
    application.add_handler(CommandHandler('top', handlers.show_top))
    
    # Добавляем обработчики для основных кнопок главного меню
    application.add_handler(CallbackQueryHandler(handlers.play_game, pattern='^play$'))
    application.add_handler(CallbackQueryHandler(handlers.balance, pattern='^balance$'))
    application.add_handler(CallbackQueryHandler(handlers.show_stats, pattern='^stats$'))
    application.add_handler(CallbackQueryHandler(handlers.rules, pattern='^rules$'))
    application.add_handler(CallbackQueryHandler(handlers.show_bonuses, pattern='^bonuses$'))
    application.add_handler(CallbackQueryHandler(handlers.show_referrals_menu, pattern='^referrals$'))
    
    # Обработчики для игр
    application.add_handler(CallbackQueryHandler(handlers.choose_game, pattern='^game_'))
    application.add_handler(CallbackQueryHandler(handlers.show_win_chances, pattern='^win_chances$'))
    application.add_handler(CallbackQueryHandler(handlers.replay_same_bet, pattern='^replay:[0-9a-f]{24}$'))
    application.add_handler(CallbackQueryHandler(handlers.play_again, pattern='^play_again$'))
    
    # Обработчики для профиля
    application.add_handler(CallbackQueryHandler(handlers.show_profile, pattern='^profile$'))
    application.add_handler(CallbackQueryHandler(handlers.request_nickname, pattern='^set_nickname$'))
    application.add_handler(CallbackQueryHandler(handlers.show_my_stats, pattern='^my_stats$'))
    application.add_handler(CallbackQueryHandler(handlers.show_achievements, pattern='^achievements$'))
    
    # Обработчики для рефералов
    application.add_handler(CallbackQueryHandler(handlers.show_referrals_menu, pattern='^referrals$'))
    application.add_handler(CallbackQueryHandler(handlers.show_my_referral_code, pattern='^my_referral_code$'))
    application.add_handler(CallbackQueryHandler(handlers.show_referral_stats, pattern='^referral_stats$'))
    application.add_handler(CallbackQueryHandler(handlers.show_referral_earnings, pattern='^referral_earnings$'))
    application.add_handler(CallbackQueryHandler(handlers.copy_referral_code, pattern='^copy_code_'))
    
    # Обработчики для дуэлей
    application.add_handler(CallbackQueryHandler(handlers.handle_duel_challenge, pattern='^duel$'))
    application.add_handler(CallbackQueryHandler(handlers.handle_duel_response, pattern='^(accept|decline)_duel_'))
    application.add_handler(CallbackQueryHandler(handlers.handle_duel_choice, pattern='^duel_choice_'))
    
    # Обработчики для возврата в меню
    application.add_handler(CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$'))
    application.add_handler(CallbackQueryHandler(handlers.back_to_menu, pattern='^back_to_menu$'))
    
    # Добавляем команду админ-панели
    application.add_handler(CommandHandler('admin', admin.admin_panel))
    application.add_handler(CommandHandler('grantstars', admin.grant_stars))
    application.add_handler(CommandHandler('balance', payments.balance_command, filters=filters.ChatType.PRIVATE))
    
    # Добавляем обработчики для кнопок админ меню
    application.add_handler(CallbackQueryHandler(admin.admin_back_to_main, pattern='^admin_back$'))
    application.add_handler(CallbackQueryHandler(admin.admin_users_menu, pattern='^admin_users$'))
    application.add_handler(CallbackQueryHandler(admin.admin_stats_menu, pattern='^admin_stats$'))
    application.add_handler(CallbackQueryHandler(admin.admin_broadcast_menu, pattern='^admin_broadcast$'))
    application.add_handler(CallbackQueryHandler(admin.admin_quick_add_menu, pattern='^admin_quick_add$'))
    application.add_handler(CallbackQueryHandler(admin.admin_quick_sub_menu, pattern='^admin_quick_sub$'))
    application.add_handler(CallbackQueryHandler(admin.admin_subscriptions_menu, pattern='^admin_subscriptions$'))
    application.add_handler(CallbackQueryHandler(admin.admin_manage_admins_menu, pattern='^admin_manage_admins$'))
    application.add_handler(CallbackQueryHandler(admin.admin_dump_db, pattern='^admin_dump_db$'))
    
    # Обработчики для управления админами
    application.add_handler(CallbackQueryHandler(admin.admin_add_admin_prompt, pattern='^admin_add_admin$'))
    application.add_handler(CallbackQueryHandler(admin.admin_remove_admin_prompt, pattern='^admin_remove_admin$'))
    application.add_handler(CallbackQueryHandler(admin.admin_list_admins, pattern='^admin_list_admins$'))
    
    # Обработчики для управления пользователями
    application.add_handler(CallbackQueryHandler(admin.admin_find_user, pattern='^admin_find_user$'))
    application.add_handler(CallbackQueryHandler(admin.admin_change_balance, pattern='^admin_change_balance$'))
    
    # Обработчики для подписок (admin_add_subscription обрабатывается ConversationHandler)
    application.add_handler(CallbackQueryHandler(admin.admin_remove_subscription_menu, pattern='^admin_remove_subscription$'))
    application.add_handler(CallbackQueryHandler(admin.admin_mark_subscription_menu, pattern='^admin_mark_subscription$'))
    application.add_handler(CallbackQueryHandler(admin.admin_delete_subscription, pattern='^admin_delete_sub_'))
    application.add_handler(CallbackQueryHandler(admin.admin_mark_user_subscribed, pattern='^admin_mark_sub_'))
    
    # ConversationHandler для добавления подписок
    admin_subscription_handler = ConversationHandler(
        entry_points=[CallbackQueryHandler(admin.admin_add_subscription_menu, pattern='^admin_add_subscription$')],
        states={
            admin.AWAIT_SUB_ID: [MessageHandler(filters.TEXT & ~filters.COMMAND, admin.process_add_subscription)]
        },
        fallbacks=[CallbackQueryHandler(admin.back_to_subscriptions_menu, pattern='^admin_subscriptions$')],
        per_user=True,
        per_chat=False,  # Не отслеживаем каждый чат отдельно
        per_message=False  # Не отслеживаем каждое сообщение отдельно
    )
    application.add_handler(admin_subscription_handler)
    
    # ConversationHandler для вывода средств
      # ConversationHandler для вывода средств
    withdrawal_handler = ConversationHandler(
        entry_points=[CallbackQueryHandler(handlers.withdraw_start, pattern='^withdraw$')],
        states={
            handlers.WITHDRAW_AMOUNT: [MessageHandler(filters.TEXT & ~filters.COMMAND, handlers.process_withdrawal_amount)]
        },
        fallbacks=[CallbackQueryHandler(handlers.start_over, pattern='^back_to_start$')],
        per_user=True,
        per_chat=False,  # Не отслеживаем каждый чат отдельно
        per_message=False
    )
    application.add_handler(withdrawal_handler)
    
    # ConversationHandler для депозитов

    
    # Обработчики для депозитов и выводов
    # Теперь обрабатываются через ConversationHandler
    
    # Обработчик для текстовых сообщений админа
    application.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, admin.handle_admin_text))
    
    # Обработчик inline запросов для кнопки "Поделиться"
    application.add_handler(InlineQueryHandler(handlers.handle_inline_query))
    
    # Импортируем и добавляем обработчики для системы помощи
    import help_system
    application.add_handler(CallbackQueryHandler(help_system.help_system.send_help, pattern='^help$'))
    application.add_handler(CallbackQueryHandler(help_system.help_system.send_faq, pattern='^faq$'))
    application.add_handler(CallbackQueryHandler(help_system.help_system.send_safety, pattern='^safety$'))
    
    # Обработчики платежей (внутренняя система звездами)
    application.add_handler(PreCheckoutQueryHandler(payments.precheckout_callback), group=-1)
    application.add_handler(MessageHandler(filters.SUCCESSFUL_PAYMENT, payments.successful_payment_callback), group=-1)
    
    # Запускаем бота
    logger.info("Бот запущен...")
    application.run_polling(allowed_updates=Update.ALL_TYPES)

if __name__ == "__main__":
    main()
