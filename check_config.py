#!/usr/bin/env python3
"""
Скрипт для проверки конфигурации Telegram бота
Проверяет все необходимые файлы, переменные окружения и зависимости
"""

import os
import sys
import importlib
from pathlib import Path

def check_python_version():
    """Проверяет версию Python"""
    print("🐍 Проверка версии Python...")
    version = sys.version_info
    if version.major < 3 or (version.major == 3 and version.minor < 8):
        print(f"❌ Требуется Python 3.8+, у вас {version.major}.{version.minor}")
        return False
    print(f"✅ Python {version.major}.{version.minor}.{version.micro}")
    return True

def check_required_files():
    """Проверяет наличие необходимых файлов"""
    print("\n📁 Проверка файлов...")
    
    required_files = [
        'main.py',
        'handlers.py', 
        'config.py',
        'database.py',
        'payments.py',
        'admin.py',
        'ui.py',
        'help_system.py'
    ]
    
    missing_files = []
    for file in required_files:
        if os.path.exists(file):
            print(f"✅ {file}")
        else:
            print(f"❌ {file} - НЕ НАЙДЕН")
            missing_files.append(file)
    
    if missing_files:
        print(f"\n⚠️ Отсутствуют файлы: {', '.join(missing_files)}")
        return False
    
    return True

def check_env_file():
    """Проверяет файл .env"""
    print("\n🔐 Проверка .env файла...")
    
    if not os.path.exists('.env'):
        print("❌ Файл .env не найден")
        print("💡 Создайте файл .env с необходимыми переменными")
        return False
    
    # Проверяем содержимое .env
    with open('.env', 'r', encoding='utf-8') as f:
        content = f.read()
    
    required_vars = ['TELEGRAM_TOKEN', 'ADMIN_ID']
    missing_vars = []
    
    for var in required_vars:
        if var in content and f"{var}=" in content:
            # Проверяем, что значение не пустое
            lines = content.split('\n')
            for line in lines:
                if line.startswith(f"{var}="):
                    value = line.split('=', 1)[1].strip()
                    if value and value != 'your_bot_token_here' and value != 'your_telegram_id_here':
                        print(f"✅ {var}")
                        break
            else:
                print(f"❌ {var} - значение не установлено")
                missing_vars.append(var)
        else:
            print(f"❌ {var} - переменная отсутствует")
            missing_vars.append(var)
    
    if missing_vars:
        print(f"\n⚠️ Отсутствуют переменные: {', '.join(missing_vars)}")
        return False
    
    return True

def check_dependencies():
    """Проверяет установленные зависимости"""
    print("\n📦 Проверка зависимостей...")
    
    required_packages = [
        'telegram',
        'aiosqlite',
        'python-dotenv',
        'psutil'
    ]
    
    missing_packages = []
    for package in required_packages:
        try:
            if package == 'telegram':
                import telegram
                print(f"✅ python-telegram-bot {telegram.__version__}")
            elif package == 'aiosqlite':
                import aiosqlite
                print(f"✅ aiosqlite")
            elif package == 'python-dotenv':
                import dotenv
                print(f"✅ python-dotenv")
            elif package == 'psutil':
                import psutil
                print(f"✅ psutil {psutil.__version__}")
        except ImportError:
            print(f"❌ {package} - НЕ УСТАНОВЛЕН")
            missing_packages.append(package)
    
    if missing_packages:
        print(f"\n⚠️ Отсутствуют пакеты: {', '.join(missing_packages)}")
        print("💡 Установите их командой: pip install -r requirements.txt")
        return False
    
    return True

def check_config_import():
    """Проверяет возможность импорта конфигурации"""
    print("\n⚙️ Проверка конфигурации...")
    
    try:
        import config
        print("✅ config.py импортируется успешно")
        
        # Проверяем основные переменные
        if hasattr(config, 'TELEGRAM_TOKEN') and config.TELEGRAM_TOKEN:
            print("✅ TELEGRAM_TOKEN установлен")
        else:
            print("❌ TELEGRAM_TOKEN не установлен")
            return False
            
        if hasattr(config, 'ADMIN_ID') and config.ADMIN_ID:
            print("✅ ADMIN_ID установлен")
        else:
            print("❌ ADMIN_ID не установлен")
            return False
            
        if hasattr(config, 'GAME_CHAT_ID'):
            print(f"✅ GAME_CHAT_ID: {config.GAME_CHAT_ID or 'Не настроен'}")
        else:
            print("❌ GAME_CHAT_ID отсутствует в config.py")
            return False
            
        print(f"✅ MIN_BET: {config.MIN_BET}")
        print(f"✅ MAX_BET: {config.MAX_BET}")
        print(f"✅ MIN_WITHDRAWAL: {config.MIN_WITHDRAWAL}")
        
    except Exception as e:
        print(f"❌ Ошибка импорта config.py: {e}")
        return False
    
    return True

def check_database():
    """Проверяет базу данных"""
    print("\n🗄️ Проверка базы данных...")
    
    if not os.path.exists('casino_bot.db'):
        print("⚠️ База данных casino_bot.db не найдена")
        print("💡 База будет создана автоматически при первом запуске")
        return True
    
    try:
        import sqlite3
        conn = sqlite3.connect('casino_bot.db')
        cursor = conn.cursor()
        
        # Проверяем основные таблицы
        cursor.execute("SELECT name FROM sqlite_master WHERE type='table'")
        tables = [row[0] for row in cursor.fetchall()]
        
        required_tables = ['users', 'referrals', 'required_subscriptions']
        missing_tables = []
        
        for table in required_tables:
            if table in tables:
                print(f"✅ Таблица {table}")
            else:
                print(f"❌ Таблица {table} отсутствует")
                missing_tables.append(table)
        
        conn.close()
        
        if missing_tables:
            print(f"\n⚠️ Отсутствуют таблицы: {', '.join(missing_tables)}")
            print("💡 Таблицы будут созданы автоматически при запуске")
            return True
        
    except Exception as e:
        print(f"❌ Ошибка проверки базы данных: {e}")
        return False
    
    return True

def check_handlers():
    """Проверяет основные обработчики"""
    print("\n🎮 Проверка обработчиков...")
    
    try:
        import handlers
        
        # Проверяем основные функции
        required_functions = [
            'start',
            'play_game',
            'balance',
            'show_stats',
            'rules',
            'show_my_stats',
            'show_achievements',
            'show_bonuses',
            'claim_daily_bonus_handler',
            'welcome_bonus_handler',
            'vip_bonuses_handler'
        ]
        
        missing_functions = []
        for func in required_functions:
            if hasattr(handlers, func):
                print(f"✅ {func}")
            else:
                print(f"❌ {func} - функция отсутствует")
                missing_functions.append(func)
        
        if missing_functions:
            print(f"\n⚠️ Отсутствуют функции: {', '.join(missing_functions)}")
            return False
        
        # Проверяем состояния
        if hasattr(handlers, 'MAIN_MENU'):
            print(f"✅ Состояния определены (MAIN_MENU = {handlers.MAIN_MENU})")
        else:
            print("❌ Состояния не определены")
            return False
            
    except Exception as e:
        print(f"❌ Ошибка проверки handlers.py: {e}")
        return False
    
    return True

def main():
    """Основная функция проверки"""
    print("🔍 ПРОВЕРКА КОНФИГУРАЦИИ TELEGRAM БОТА")
    print("=" * 50)
    
    checks = [
        check_python_version,
        check_required_files,
        check_env_file,
        check_dependencies,
        check_config_import,
        check_database,
        check_handlers
    ]
    
    results = []
    for check in checks:
        try:
            result = check()
            results.append(result)
        except Exception as e:
            print(f"❌ Ошибка при выполнении проверки: {e}")
            results.append(False)
    
    print("\n" + "=" * 50)
    print("📊 РЕЗУЛЬТАТЫ ПРОВЕРКИ")
    print("=" * 50)
    
    passed = sum(results)
    total = len(results)
    
    if passed == total:
        print("🎉 ВСЕ ПРОВЕРКИ ПРОЙДЕНЫ УСПЕШНО!")
        print("✅ Бот готов к запуску")
        print("\n💡 Для запуска используйте: python start_bot.py")
    else:
        print(f"⚠️ ПРОЙДЕНО {passed}/{total} ПРОВЕРОК")
        print("❌ Обнаружены проблемы, которые нужно исправить")
        print("\n🔧 Рекомендации:")
        if not check_env_file():
            print("• Создайте файл .env с необходимыми переменными")
        if not check_dependencies():
            print("• Установите недостающие зависимости: pip install -r requirements.txt")
        if not check_handlers():
            print("• Проверьте файл handlers.py на наличие ошибок")
    
    print("\n" + "=" * 50)
    return passed == total

if __name__ == "__main__":
    success = main()
    if not success:
        sys.exit(1)
