import os
import sys
import psutil
import subprocess
import time

def check_bot_running():
    """Проверяет, запущен ли уже бот"""
    for proc in psutil.process_iter(['pid', 'name', 'cmdline']):
        try:
            if proc.info['name'] and 'python' in proc.info['name'].lower():
                cmdline = proc.info['cmdline']
                if cmdline and any('main.py' in arg for arg in cmdline):
                    print(f"❌ Бот уже запущен! PID: {proc.info['pid']}")
                    print(f"Команда: {' '.join(cmdline)}")
                    return True
        except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
            pass
    
    print("✅ Бот не запущен, можно запускать")
    return False

def start_bot():
    """Запускает бота"""
    print("🚀 Запуск Telegram бота...")
    
    try:
        # Запускаем бота в новом процессе
        process = subprocess.Popen([sys.executable, 'main.py'], 
                                 cwd=os.path.dirname(os.path.abspath(__file__)),
                                 stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE,
                                 text=True)
        
        print(f"✅ Бот запущен с PID: {process.pid}")
        print("📱 Бот готов к работе!")
        print("\nДля остановки бота используйте Ctrl+C или запустите stop_bot.py")
        
        # Ждем немного и проверяем статус
        time.sleep(2)
        if process.poll() is None:
            print("✅ Процесс бота активен")
        else:
            print("❌ Процесс бота завершился неожиданно")
            stdout, stderr = process.communicate()
            if stderr:
                print(f"Ошибки: {stderr}")
        
        return process
        
    except Exception as e:
        print(f"❌ Ошибка при запуске бота: {e}")
        return None

def main():
    print("=== Запуск Telegram бота ===")
    
    # Проверяем, не запущен ли уже бот
    if check_bot_running():
        print("\nДля остановки существующего бота запустите stop_bot.py")
        input("Нажмите Enter для выхода...")
        return
    
    # Проверяем наличие необходимых файлов
    if not os.path.exists('main.py'):
        print("❌ Файл main.py не найден!")
        input("Нажмите Enter для выхода...")
        return
    
    if not os.path.exists('config.py'):
        print("❌ Файл config.py не найден!")
        input("Нажмите Enter для выхода...")
        return
    
    # Запускаем бота
    process = start_bot()
    
    if process:
        try:
            # Ждем завершения процесса
            process.wait()
        except KeyboardInterrupt:
            print("\n🛑 Остановка бота...")
            process.terminate()
            try:
                process.wait(timeout=5)
                print("✅ Бот остановлен")
            except subprocess.TimeoutExpired:
                print("⚠️ Принудительная остановка...")
                process.kill()
                print("✅ Бот принудительно остановлен")

if __name__ == "__main__":
    main()
