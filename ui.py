import os
from telegram import InlineKeyboardButton, InlineKeyboardMarkup

def get_main_menu_keyboard() -> InlineKeyboardMarkup:
    keyboard = [
        [InlineKeyboardButton("Профиль · История · Поддержка", callback_data="svc:home")],
        [InlineKeyboardButton("✦ Открыть LOOT STARS", url=os.getenv("MINI_APP_LINK", "https://t.me/lootstarssbot/lootstars"))],
        [InlineKeyboardButton("🎲 Играть", callback_data="play")],
        [
            InlineKeyboardButton("💰 Баланс", callback_data="balance"),
            InlineKeyboardButton("📊 Статистика", callback_data="stats")
        ],
        [
            InlineKeyboardButton("📜 Правила", callback_data="rules"),
            InlineKeyboardButton("🎁 Бонусы", callback_data="bonuses")
        ],
        [
            InlineKeyboardButton("👥 Рефералы", callback_data="referrals")
        ]
    ]
    return InlineKeyboardMarkup(keyboard)

def get_balance_keyboard() -> InlineKeyboardMarkup:
    keyboard = [
        [
            InlineKeyboardButton("💳 Пополнить", callback_data="deposit"),
            InlineKeyboardButton("📤 Вывести", callback_data="withdraw")
        ],
        [InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]
    ]
    return InlineKeyboardMarkup(keyboard)

async def get_balance_keyboard_with_deposit_check(user_id: int) -> InlineKeyboardMarkup:
    """Создает клавиатуру баланса с проверкой доступности вывода"""
    import database
    
    # Получаем финансовую статистику
    financial_stats = await database.get_user_financial_stats(user_id)
    total_deposits = financial_stats.get('total_deposits', 0)
    
    # Вывод всегда доступен
    withdraw_button = InlineKeyboardButton("📤 Вывести", callback_data="withdraw")
    
    keyboard = [
        [
            InlineKeyboardButton("💳 Пополнить", callback_data="deposit"),
            withdraw_button
        ],
        [InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]
    ]
    return InlineKeyboardMarkup(keyboard)

def get_back_to_menu_keyboard_simple() -> InlineKeyboardMarkup:
    keyboard = [[InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]]
    return InlineKeyboardMarkup(keyboard)

def get_back_to_menu_keyboard_nested() -> InlineKeyboardMarkup:
    """Клавиатура для возврата в главное меню из вложенных меню"""
    keyboard = [[InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]]
    return InlineKeyboardMarkup(keyboard)

def get_game_choice_keyboard() -> InlineKeyboardMarkup:
    keyboard = [
        [
            InlineKeyboardButton("🎲 Кости", callback_data="game_dice"),
            InlineKeyboardButton("🏀 Баскетбол", callback_data="game_basketball"),
        ],
        [
            InlineKeyboardButton("⚽ Футбол", callback_data="game_football"),
            InlineKeyboardButton("🎰 Слоты", callback_data="game_dart"),
        ],
        [InlineKeyboardButton("⚔️ Дуэль", callback_data="game_duel")],
        [InlineKeyboardButton("📊 Шансы выигрыша", callback_data="win_chances")],
        [InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]
    ]
    return InlineKeyboardMarkup(keyboard)

def get_deposit_options_keyboard() -> InlineKeyboardMarkup:
    keyboard = [
        [
            InlineKeyboardButton("100 ⭐", callback_data="deposit_100"),
            InlineKeyboardButton("500 ⭐", callback_data="deposit_500"),
            InlineKeyboardButton("1000 ⭐", callback_data="deposit_1000"),
        ],
        [
            InlineKeyboardButton("2000 ⭐", callback_data="deposit_2000"),
            InlineKeyboardButton("5000 ⭐", callback_data="deposit_5000"),
        ],
        [InlineKeyboardButton("💎 Своя сумма", callback_data="deposit_custom")],
        [InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]
    ]
    return InlineKeyboardMarkup(keyboard)

def get_profile_keyboard() -> InlineKeyboardMarkup:
    keyboard = [
        [InlineKeyboardButton("👤 Изменить ник", callback_data="set_nickname")],
        [InlineKeyboardButton("📊 Моя статистика", callback_data="my_stats")],
        [InlineKeyboardButton("🏆 Мои достижения", callback_data="achievements")],
        [InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]
    ]
    return InlineKeyboardMarkup(keyboard)

def get_bonuses_keyboard() -> InlineKeyboardMarkup:
    keyboard = [
        [InlineKeyboardButton("🎁 Ежедневный бонус", callback_data="daily_bonus")],
        [InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]
    ]
    return InlineKeyboardMarkup(keyboard)

def get_quick_bet_keyboard() -> InlineKeyboardMarkup:
    keyboard = [
        [
            InlineKeyboardButton("1 ⭐", callback_data="quick_bet_1"),
            InlineKeyboardButton("5 ⭐", callback_data="quick_bet_5"),
            InlineKeyboardButton("10 ⭐", callback_data="quick_bet_10"),
        ],
        [
            InlineKeyboardButton("25 ⭐", callback_data="quick_bet_25"),
            InlineKeyboardButton("50 ⭐", callback_data="quick_bet_50"),
            InlineKeyboardButton("100 ⭐", callback_data="quick_bet_100"),
        ],
        [InlineKeyboardButton("💎 Своя сумма", callback_data="custom_bet")],
        [InlineKeyboardButton("⬅️ Назад", callback_data="back_to_start")]
    ]
    return InlineKeyboardMarkup(keyboard)

def get_referral_keyboard() -> InlineKeyboardMarkup:
    keyboard = [
        [InlineKeyboardButton("🔗 Мой реферальный код", callback_data="my_referral_code")],
        [InlineKeyboardButton("📊 Статистика рефералов", callback_data="referral_stats")],
        [InlineKeyboardButton("💰 Заработок с рефералов", callback_data="referral_earnings")],
        [InlineKeyboardButton("⬅️ Назад в меню", callback_data="back_to_start")]
    ]
    return InlineKeyboardMarkup(keyboard)

def get_referral_code_keyboard(referral_code: str) -> InlineKeyboardMarkup:
    keyboard = [
        [InlineKeyboardButton("📋 Скопировать код", callback_data=f"copy_code_{referral_code}")],
        [InlineKeyboardButton("📤 Поделиться", switch_inline_query=f"referral_{referral_code}")],
        [InlineKeyboardButton("⬅️ Назад", callback_data="back_to_start")]
    ]
    return InlineKeyboardMarkup(keyboard)

def get_back_to_referrals_keyboard() -> InlineKeyboardMarkup:
    keyboard = [[InlineKeyboardButton("⬅️ Назад к рефералам", callback_data="referrals")]]
    return InlineKeyboardMarkup(keyboard)

# --- Клавиатуры для админ-панели ---

def get_admin_panel_keyboard() -> InlineKeyboardMarkup:
    """Возвращает главную клавиатуру админ-панели."""
    keyboard = [
        [InlineKeyboardButton("📊 Статистика", callback_data="admin_stats")],
        [InlineKeyboardButton("📢 Рассылка", callback_data="admin_broadcast")],
        [InlineKeyboardButton("➕/➖ Баланс", callback_data="admin_balance")],
        [InlineKeyboardButton("📜 Обязательные подписки", callback_data="admin_subscriptions")],
        [InlineKeyboardButton("🎮 Игровой чат", callback_data="admin_game_chat")],
        [InlineKeyboardButton("👥 Управление админами", callback_data="admin_manage_admins")],
        [InlineKeyboardButton("💾 Дамп базы данных", callback_data="admin_dump_db")],
    ]
    return InlineKeyboardMarkup(keyboard)

def get_admin_subscriptions_keyboard() -> InlineKeyboardMarkup:
    """Возвращает клавиатуру для меню управления подписками."""
    keyboard = [
        [InlineKeyboardButton("➕ Добавить подписку", callback_data="admin_add_subscription")],
        [InlineKeyboardButton("➖ Удалить подписку", callback_data="admin_remove_subscription")],
        [InlineKeyboardButton("✅ Отметить подписку юзеру", callback_data="admin_mark_subscription")],
        [InlineKeyboardButton("⬅️ Назад в админ-панель", callback_data="admin_panel")]
    ]
    return InlineKeyboardMarkup(keyboard)

def get_admin_manage_admins_keyboard() -> InlineKeyboardMarkup:
    """Возвращает клавиатуру для меню управления администраторами."""
    keyboard = [
        [InlineKeyboardButton("➕ Добавить админа", callback_data="admin_add_admin")],
        [InlineKeyboardButton("➖ Удалить админа", callback_data="admin_remove_admin")],
        [InlineKeyboardButton("📋 Список админов", callback_data="admin_list_admins")],
        [InlineKeyboardButton("⬅️ Назад в админ-панель", callback_data="admin_panel")]
    ]
    return InlineKeyboardMarkup(keyboard)
