import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from dotenv import load_dotenv

# Загружаем переменные из файла .env
load_dotenv()

DB_URL = os.getenv("DB_URL")

# Проверка, что переменная загрузилась
if DB_URL is None:
    raise ValueError("DB_URL не найдена в файле .env! Проверьте файл .env")

print(f"Подключение к БД: {DB_URL}")  # Для отладки (уберите после проверки)

engine = create_engine(
    DB_URL,
    pool_pre_ping=True,
    pool_recycle=1800,
    pool_size=5,
    max_overflow=10,
    pool_timeout=30
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

class Base(DeclarativeBase):
    pass