import os
import asyncio
import json
import requests
from aiogram import Bot, Dispatcher, types
from aiogram.filters import Command
from aiogram.types import Message, InlineKeyboardMarkup, InlineKeyboardButton, WebAppInfo
from dotenv import load_dotenv

load_dotenv()

BOT_TOKEN = os.getenv("BOT_TOKEN")
API_URL = os.getenv("API_URL")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

bot = Bot(token=BOT_TOKEN)
dp = Dispatcher()

WEBAPP_URL = os.getenv("WEBAPP_URL")+"?v="+os.getenv("WEBAPP_VER")

@dp.message(Command("start"))
async def start(msg: Message):
    # Создаем кнопку для открытия мини-приложения
    web_app = WebAppInfo(url=WEBAPP_URL)
    keyboard = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="🚀 Открыть приложение", web_app=web_app)],
            [InlineKeyboardButton(text="ℹ️ О проекте", callback_data="info")]
        ]
    )
    
    await msg.answer(
        "🎓 Добро пожаловать в профориентационный бот!\n\n"
        "Я помогу тебе выбрать профессию мечты. Нажми на кнопку ниже, "
        "чтобы открыть полноценное приложение с тестами и рекомендациями.",
        reply_markup=keyboard
    )


@dp.callback_query()
async def handle_callback(callback: types.CallbackQuery):
    if callback.data == "info":
        await callback.message.answer(
            "ℹ️ О проекте:\n\n"
            "Этот бот помогает школьникам и студентам выбрать профессию "
            "с помощью тестов и персональных рекомендаций.\n\n"
            "Используйте приложение для прохождения теста и получения "
            "полных рекомендаций!"
        )
    await callback.answer()


@dp.message()
async def unknown(msg: Message):
    await msg.answer(
        "Используй /start чтобы начать"
    )


async def main():
    print("🤖 Бот запущен и готов к работе!")
    print("✅ Мини-приложение доступно по адресу:")
    print(WEBAPP_URL)
    await bot.delete_webhook(drop_pending_updates=True)
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())