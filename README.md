# 🎓 Профориентационный бот (Career Guidance Bot)

Система профориентации, состоящая из Telegram Mini App, FastAPI-сервера и базы данных MySQL. Позволяет пользователям проходить тестирование и получать персонализированные рекомендации профессий с помощью LLM (AI).

##  Прототип

https://www.figma.com/design/mf3HyTj8unRkRXckM6jnkw/final_version_v100.%D1%80%D1%83?node-id=0-1&t=jzc9aj5Bmbr2e3XG-1

## 📁 Структура проекта

```
├── tgbot_server/        # Telegram бот (aiogram)
├── uvicorn_server/      # Backend API (FastAPI)
│   ├── models/          # SQLAlchemy модели
│   ├── schemas/         # Pydantic схемы
│   └── services/        # Бизнес-логика (LLM, рекомендации)
└── web_app/             # Telegram Web App (Frontend)
    ├── index.html       # Основное приложение
    ├── admin.html       # Админ-панель
    └── styles*.css      # Стили
```

## 🛠 Технологии и пакеты

### Backend (`uvicorn_server/`)
| Технология | Назначение |
|---|---|
| **FastAPI** | Основной веб-фреймворк |
| **SQLAlchemy 2.0** | ORM для работы с БД |
| **PyMySQL** | Драйвер для MySQL |
| **OpenAI SDK** | Подключение к LLM через OpenRouter |
| **Pydantic** | Валидация и сериализация данных |
| **Uvicorn** | ASGI сервер |

### Telegram бот (`tgbot_server/`)
| Технология | Назначение |
|---|---|
| **aiogram 3.x** | Фреймворк для Telegram ботов |
| **python-dotenv** | Загрузка переменных окружения |

### Frontend (`web_app/`)
| Технология | Назначение |
|---|---|
| **HTML5 / CSS3** | Разметка и стилизация |
| **JavaScript (ES6+)** | Клиентская логика |
| **Telegram Web App SDK** | Интеграция с Telegram |

### База данных
- **MySQL 8.0+** — основная СУБД
- **Connection Pooling** — оптимизация подключений

## ⚙️ Файл `.env`

Создайте файл `.env` в директории `uvicorn_server/`:

```env
# Строка подключения к базе данных
DB_URL=mysql+pymysql://<user>:<password>@<host>:<port>/<database_name>

# API ключ для OpenRouter (LLM)
# Получить: https://openrouter.ai/
OPENAI_API_KEY=sk-or-v1-xxxxxxxxxxxxxxxxxxxxxxxx
```

Для Telegram бота создайте `.env` в `tgbot_server/`:

```env
# Токен бота от @BotFather
BOT_TOKEN=123456789:ABCdefGHIjklMNOpqrsTUVwxyz

# URL backend API
API_URL=https://api.example.com:8000

# Ключ OpenRouter (если используется в боте)
OPENAI_API_KEY=sk-or-v1-xxxxxxxxxxxxxxxxxxxxxxxx
```

## 🚀 Запуск сервера

### 1. Установка зависимостей

**Backend:**
```bash
cd uvicorn_server
pip install fastapi uvicorn sqlalchemy pymysql openai python-dotenv
```

**Telegram бот:**
```bash
cd tgbot_server
pip install aiogram python-dotenv requests
```

### 2. Запуск сервисов

**Backend API:**
```bash
cd uvicorn_server
uvicorn main:app --host 0.0.0.0 --port 8000 --reload --ssl-certfile certificate.pem --ssl-keyfile privkey.pem

```

**Telegram бот:**
```bash
cd tgbot_server
python bot.py
```

### 3. Настройка Web App

В @BotFather настройте Web App:
- Команда: `/app`
- URL: `https://your-domain.com/web_app/index.html`

## 📋 Функционал

### 👤 Пользовательское приложение
| Функция | Описание |
|---|---|
| **Регистрация** | ФИО, дата рождения, телефон, email |
| **Основной тест** | 5 вопросов из БД (вопросы загружаются с сервера) |
| **Индивидуальный тест** | LLM генерирует до 5 персональных вопросов |
| **Рекомендации** | AI подбирает профессии с процентом совпадения |
| **Карточка профессии** | Описание, требования, навыки, рекомендуемые курсы |
| **Поиск вакансий** | Кнопка перехода на HH.ru |
| **Профиль** | Просмотр данных пользователя и статуса тестов |
| **Повторное прохождение** | Возможность перепройти тест (с подтверждением) |

### 📚 Курсы
| Функция | Описание |
|---|---|
| **Список курсов** | Все доступные курсы с фильтрацией |
| **Запись на курс** | Кнопка "Записаться" в деталях профессии |
| **Статусы курсов** | В процессе ✅, Завершён 🟢, Отменён 🔴 |
| **Сортировка** | По статусу: активные → завершённые → отменённые |

### 🔧 Админ-панель
| Раздел | Возможности |
|---|---|
| **📊 Обзор** | Статистика (пользователи, профессии, курсы, вопросы) |
| **👥 Пользователи** | Список, назначение/снятие прав админа, удаление |
| **💼 Профессии** | CRUD, управление требованиями и навыками |
| **📚 Курсы** | CRUD курсы, добавление провайдеров |
| **❓ Вопросы** | CRUD вопросы теста с вариантами ответов |

### 🤖 Telegram бот
| Команда | Описание |
|---|---|
| `/start` | Приветствие + кнопка открытия приложения |
| `/app` | Кнопка открытия веб-приложения |
| Inline-кнопки | Открытие Web App внутри Telegram |

## 🧠 LLM (AI) интеграция

Используется **Google Gemma 3 27B** через OpenRouter API:

1. **Генерация вопросов** — AI создаёт персональные вопросы на основе ответов пользователя
2. **Подбор профессии** — AI анализирует все ответы и определяет процент совпадения с каждой профессией
3. **Fallback** — При недоступности LLM возвращаются резервные вопросы/профессии
4. **Валидация** — Строгая проверка, что LLM возвращает только профессии из списка

## 🔒 Безопасность

- Проверка прав админа (`is_admin`) для доступа к `/admin`
- Защита от повторной отправки форм
- Fallback-механизмы при недоступности LLM или БД
- CORS-политика ограничена доменом `badipro.ru`

## 🗄 База данных

### Основные таблицы
- `users` — пользователи
- `professions` — профессии с описанием
- `questions` / `question_options` — вопросы теста
- `answers` — ответы пользователей
- `recommendations` — сохранённые рекомендации
- `courses` / `course_providers` — курсы и провайдеры
- `user_courses` — записи пользователей на курсы
- `requirements` / `skills` — требования и навыки
- `professions_courses` — связь профессий и курсов

##№ Демонстрация работы

- Демонстрация работы приложения от лица пользователя представлена в файле "video_demonstration.mp4"