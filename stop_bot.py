import os
import signal
import psutil
import subprocess

def stop_all_python_processes():
    """Останавливает все процессы Python"""
    print("Поиск процессов Python...")
    
    # Находим все процессы Python
    python_processes = []
    for proc in psutil.process_iter(['pid', 'name', 'cmdline']):
        try:
            if proc.info['name'] and 'python' in proc.info['name'].lower():
                cmdline = proc.info['cmdline']
                if cmdline and any('main.py' in arg for arg in cmdline):
                    python_processes.append(proc)
                    print(f"Найден процесс Python: PID {proc.info['pid']}, Команда: {' '.join(cmdline)}")
        except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
            pass
    
    if not python_processes:
        print("Процессы Python с main.py не найдены")
        return
    
    # Останавливаем процессы
    for proc in python_processes:
        try:
            print(f"Останавливаю процесс {proc.info['pid']}...")
            proc.terminate()
            proc.wait(timeout=5)
            print(f"Процесс {proc.info['pid']} остановлен")
        except psutil.TimeoutExpired:
            print(f"Принудительно завершаю процесс {proc.info['pid']}...")
            proc.kill()
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            print(f"Не удалось остановить процесс {proc.info['pid']}")
    
    print("Все процессы Python остановлены")

def check_running_processes():
    """Проверяет, есть ли запущенные процессы Python"""
    print("Проверка запущенных процессов Python...")
    
    for proc in psutil.process_iter(['pid', 'name', 'cmdline']):
        try:
            if proc.info['name'] and 'python' in proc.info['name'].lower():
                cmdline = proc.info['cmdline']
                if cmdline and any('main.py' in arg for arg in cmdline):
                    print(f"АКТИВЕН: PID {proc.info['pid']}, Команда: {' '.join(cmdline)}")
                    return True
        except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
            pass
    
    print("Активных процессов Python не найдено")
    return False

if __name__ == "__main__":
    print("=== Остановка Telegram бота ===")
    
    # Проверяем текущие процессы
    if check_running_processes():
        # Останавливаем все процессы
        stop_all_python_processes()
        
        # Проверяем еще раз
        print("\nПроверка после остановки...")
        check_running_processes()
    else:
        print("Бот не запущен")
    
    input("\nНажмите Enter для выхода...")
