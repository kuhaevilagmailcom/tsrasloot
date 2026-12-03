import os
from dotenv import load_dotenv

load_dotenv()

TELEGRAM_TOKEN = (os.getenv("TELEGRAM_TOKEN") or os.getenv("BOT_TOKEN") or "").strip()
# The current requested launch is a closed, non-redeemable play session.
# Set LOOT_CLOSED_TEST=0 explicitly to restore the prior read-only production UI.
LOOT_CLOSED_TEST = os.getenv("LOOT_CLOSED_TEST", "1") == "1"
if LOOT_CLOSED_TEST:
    test_token = (os.getenv("LOOT_TEST_BOT_TOKEN") or "").strip()
    if test_token:
        TELEGRAM_TOKEN = test_token
try:
    ADMIN_IDS = frozenset(
        int(value.strip())
        for item in (os.getenv("ADMIN_ID", ""), os.getenv("ADMIN_IDS", ""))
        for value in item.split(",")
        if value.strip()
    )
except ValueError as exc:
    raise ValueError("ADMIN_ID и ADMIN_IDS должны содержать числовые Telegram ID") from exc
ADMIN_CHAT_ID = os.getenv("ADMIN_CHAT_ID")
GAME_CHAT_ID = os.getenv("GAME_CHAT_ID")  # Добавляем недостающую переменную

if not TELEGRAM_TOKEN:
    raise ValueError("Необходимо указать BOT_TOKEN или TELEGRAM_TOKEN")
if not ADMIN_IDS or min(ADMIN_IDS) <= 0 or max(ADMIN_IDS) >= 2**63:
    raise ValueError("Укажите положительные Telegram ID в ADMIN_IDS или ADMIN_ID")

# Безопасная загрузка числовых значений с валидацией
try:
    MIN_BET = int(os.getenv("MIN_BET", 1))
    if MIN_BET < 1:
        raise ValueError("MIN_BET должен быть больше 0")
except (ValueError, TypeError):
    MIN_BET = 1
    print("⚠️ MIN_BET установлен в значение по умолчанию: 1")

try:
    MAX_BET = int(os.getenv("MAX_BET", 100000))
    if MAX_BET <= MIN_BET:
        raise ValueError("MAX_BET должен быть больше MIN_BET")
except (ValueError, TypeError):
    MAX_BET = 100000
    print("⚠️ MAX_BET установлен в значение по умолчанию: 100000")

try:
    MIN_WITHDRAWAL = int(os.getenv("MIN_WITHDRAWAL", 500))
    if MIN_WITHDRAWAL < 1:
        raise ValueError("MIN_WITHDRAWAL должен быть больше 0")
except (ValueError, TypeError):
    MIN_WITHDRAWAL = 500
    print("⚠️ MIN_WITHDRAWAL установлен в значение по умолчанию: 500")

# Настройки для VIP-статуса
try:
    VIP_GAMES_THRESHOLD = int(os.getenv("VIP_GAMES_THRESHOLD", 100))
    if VIP_GAMES_THRESHOLD < 1:
        raise ValueError("VIP_GAMES_THRESHOLD должен быть больше 0")
except (ValueError, TypeError):
    VIP_GAMES_THRESHOLD = 100
    print("⚠️ VIP_GAMES_THRESHOLD установлен в значение по умолчанию: 100")

try:
    VIP_BALANCE_THRESHOLD = int(os.getenv("VIP_BALANCE_THRESHOLD", 1000))
    if VIP_BALANCE_THRESHOLD < 1:
        raise ValueError("VIP_BALANCE_THRESHOLD должен быть больше 0")
except (ValueError, TypeError):
    VIP_BALANCE_THRESHOLD = 1000
    print("⚠️ VIP_BALANCE_THRESHOLD установлен в значение по умолчанию: 1000")

# Выводим текущую конфигурацию
print(f"✅ Конфигурация загружена:")
print(f"   MIN_BET: {MIN_BET}")
print(f"   MAX_BET: {MAX_BET}")
print(f"   MIN_WITHDRAWAL: {MIN_WITHDRAWAL}")
print(f"   VIP_GAMES_THRESHOLD: {VIP_GAMES_THRESHOLD}")
print(f"   VIP_BALANCE_THRESHOLD: {VIP_BALANCE_THRESHOLD}")
print(f"   GAME_CHAT_ID: {GAME_CHAT_ID or 'Не настроен'}")
