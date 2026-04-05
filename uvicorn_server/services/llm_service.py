import os
import re
import json
from openai import OpenAI
from openai._exceptions import APIStatusError
from sqlalchemy.orm import Session

client = OpenAI(
    base_url="https://openrouter.ai/api/v1",
    api_key=os.getenv("OPENAI_API_KEY")
)

MODELS = [
    "google/gemma-3-27b-it:free",
    "google/gemma-3-12b-it:free",
    "google/gemma-3-4b-it:free",
    "google/gemma-3n-e4b-it:free",
    "google/gemma-3n-e2b-it:free",
    "openrouter/free"
]

# Текущая рабочая модель (по умолчанию основная)
DEFAULT_MODEL = MODELS[0]


def _extract_json(content: str):
    """Извлекает JSON-массив из текста ответа LLM."""
    # Попытка 1: весь контент — валидный JSON
    try:
        return json.loads(content.strip())
    except json.JSONDecodeError:
        pass

    # Попытка 2: извлекаем из markdown-блока ```json ... ```
    match = re.search(r'```(?:json)?\s*\n?([\s\S]*?)\n?```', content)
    if match:
        try:
            return json.loads(match.group(1).strip())
        except json.JSONDecodeError:
            pass

    # Попытка 3: ищем первый JSON-массив [...] в тексте
    match = re.search(r'\[[\s\S]*\]', content)
    if match:
        try:
            return json.loads(match.group(0).strip())
        except json.JSONDecodeError:
            pass

    # Попытка 4: ищем первый JSON-объект {...} в тексте
    match = re.search(r'\{[\s\S]*\}', content)
    if match:
        try:
            return json.loads(match.group(0).strip())
        except json.JSONDecodeError:
            pass

    raise ValueError(f"Could not extract JSON from LLM response:\n{content[:500]}")


def _call_llm(prompt: str, temperature: float, max_tokens: int) -> object:
    """Вызов LLM с fallback на альтернативные модели при 429.
    При успешном ответе альтернативной модели она запоминается как DEFAULT_MODEL.
    """
    global DEFAULT_MODEL

    # Порядок: сначала текущая рабочая, потом остальные
    order = [DEFAULT_MODEL] + [m for m in MODELS if m != DEFAULT_MODEL]
    tried = set()

    for i, model_name in enumerate(order):
        if model_name in tried:
            continue
        tried.add(model_name)

        try:
            completion = client.chat.completions.create(
                model=model_name,
                messages=[{"role": "user", "content": prompt}],
                temperature=temperature,
                max_tokens=max_tokens
            )
            # Если сработал fallback — запоминаем рабочую модель
            if model_name != DEFAULT_MODEL:
                print(f"LLM model switched: {DEFAULT_MODEL} -> {model_name}")
                DEFAULT_MODEL = model_name
            return completion

        except APIStatusError as e:
            if e.status_code == 429:
                print(f"Rate limited on {model_name}, trying next...")
                continue
            raise  # Пробрасываем другие ошибки

    # Все модели вернули 429 — сбрасываем на основную для следующей попытки
    DEFAULT_MODEL = MODELS[0]
    raise Exception("All LLM models returned 429 (rate limited)")


def generate_personal_questions(user_answers: list, professions_data: list, db: Session) -> list:
    """
    Генерирует до 5 персональных вопросов на основе ответов пользователя
    """
    answers_text = "\n".join([f"Q: {a['question']}\nA: {a['answer']}" for a in user_answers])

    professions_context = "\n".join([
        f"- {p['name']}: {p.get('description', '')} | Требования: {', '.join(p.get('requirements', []))}"
        for p in professions_data[:15]
    ])

    prompt = f"""Пользователь прошёл базовый тест профориентации. Вот его ответы:
{answers_text}

Доступные профессии:
{professions_context}

Создай до 5 дополнительных персональных вопросов (минимум 5), чтобы лучше определить подходящую профессию.
Вопросы должны быть конкретными, помогать выбрать между смежными профессиями.

Ответь ТОЛЬКО в формате JSON массива, без дополнительного текста:
[
  {{"text": "Вопрос 1", "options": ["Вариант A", "Вариант B", "Вариант C", "Вариант D"]}},
  {{"text": "Вопрос 2", "options": ["Вариант A", "Вариант B", "Вариант C", "Вариант D"]}}
]"""

    max_retries = 3
    last_error = None

    for attempt in range(max_retries):
        try:
            completion = _call_llm(
                prompt=prompt,
                temperature=0.7,
                max_tokens=1000
            )

            content = completion.choices[0].message.content
            if not content:
                raise ValueError("LLM returned empty response (content is None)")
            questions = _extract_json(content)
            # Добавляем id для каждого вопроса
            for idx, q in enumerate(questions):
                q["id"] = f"personal_{idx}"
            return questions[:5]

        except ValueError as e:
            last_error = e
            print(f"LLM generate retry {attempt + 1}/{max_retries}: {e}")
            continue
        except Exception as e:
            print(f"LLM generate error: {e}")
            raise

    # Если все попытки не удались — возвращаем fallback вопросы
    print(f"LLM generate failed after {max_retries} retries, returning fallback")
    return [
        {"id": "personal_0", "text": "Предпочитаете ли вы работать с людьми или с технологиями?", "options": ["С людьми", "С технологиями", "Поровну", "Зависит от задачи"]},
        {"id": "personal_1", "text": "Готовы ли вы к работе с нестандартным графиком?", "options": ["Да, легко", "Иногда", "Предпочитаю стабильность", "Только 5/2"]},
    ]


def match_profession(user_answers: list, personal_answers: list, professions_data: list, user_age: int) -> list:
    """
    LLM подбирает профессию на основе всех ответов.
    Строго ограничивает результат только профессиями из предоставленного списка.
    """
    all_answers = "\n".join([f"Q: {a.get('question', '')}\nA: {a['answer']}" for a in user_answers])
    if personal_answers:
        all_answers += "\n\nПерсональные вопросы:\n" + "\n".join([
            f"Q: {a.get('question', '')}\nA: {a['answer']}" for a in personal_answers
        ])

    # Создаём список разрешённых названий для проверки
    allowed_names = {p["name"] for p in professions_data}

    professions_context = json.dumps(professions_data, ensure_ascii=False, indent=2)
    allowed_list = "\n".join([f"- {p['name']}" for p in professions_data])

    prompt = f"""Пользователь ищет подходящую профессию.

Ответы пользователя:
{all_answers}

Возраст пользователя: {user_age}

ВАЖНО: Ты можешь рекомендовать ТОЛЬКО профессии из следующего списка. Не предлагай никакие другие профессии!
Список разрешённых профессий:
{allowed_list}

Доступные профессии с требованиями:
{professions_context}

Проанализируй ответы пользователя и определи, какие профессии ему больше всего подходят.
Для каждой профессии укажи процент совпадения (0-100).

ВАЖНО: Ты ОБЯЗАН вернуть МИНИМУМ 5 профессий. Если список разрешённых профессий содержит 5 и более позиций — включи как минимум 5 из них.

ОГРАНИЧЕНИЯ:
1. Название профессии должно ТОЧНО совпадать с одним из названий в списке разрешённых профессий.
2. Не используй выдуманные или изменённые названия.
3. Включи МИНИМУМ 5 профессий в ответ.
4. Если ни одна профессия не подходит хорошо, всё равно выбери наиболее подходящие из списка.

Ответь ТОЛЬКО в формате JSON массива, без дополнительного текста:
[
  {{"profession": "Точное название из списка", "score": 85, "reason": "Краткое объяснение почему подходит"}}
]

Отсортируй по убыванию score. ОБЯЗАТЕЛЬНО включи минимум 5 профессий."""

    max_retries = 5
    last_error = None

    for attempt in range(max_retries):
        try:
            completion = _call_llm(
                prompt=prompt,
                temperature=0.3,
                max_tokens=2000
            )

            content = completion.choices[0].message.content
            if not content:
                raise ValueError("LLM returned empty response (content is None)")
            recommendations = _extract_json(content)

            # Фильтруем и валидируем: оставляем только профессии из разрешённого списка
            valid_recommendations = []
            invalid_names = []
            for rec in recommendations:
                prof_name = rec.get("profession", "").strip()
                if prof_name in allowed_names:
                    valid_recommendations.append(rec)
                else:
                    invalid_names.append(prof_name)

            # Проверяем минимальное количество (5 профессий)
            too_few = len(valid_recommendations) < 5

            # Если есть невалидные профессии или слишком мало — повторяем запрос
            if (invalid_names or too_few) and attempt < max_retries - 1:
                reasons = []
                if invalid_names:
                    reasons.append(f"Недопустимые названия: {', '.join(invalid_names)}")
                if too_few:
                    reasons.append(f"Возвращено только {len(valid_recommendations)} профессий (нужно минимум 5)")

                print(f"LLM match attempt {attempt + 1}: {'; '.join(reasons)}")
                prompt = f"""КРИТИЧЕСКАЯ ОШИБКА: {' и '.join(reasons).lower()}!

ДОПУСТИМЫЕ НАЗВАНИЯ (используй ТОЛЬКО их):
{allowed_list}

ТРЕБОВАНИЯ:
1. Используй ТОЛЬКО допустимые названия профессий.
2. ОБЯЗАТЕЛЬНО верни МИНИМУМ 5 профессий.

Повтори ответ, исправив ошибки.

Ответь ТОЛЬКО в формате JSON массива:
[
  {{"profession": "Точное название из списка", "score": 85, "reason": "Краткое объяснение"}}
]"""
                continue

            # Если после всех попыток есть невалидные — фильтруем их
            if valid_recommendations:
                valid_recommendations.sort(key=lambda x: x.get("score", 0), reverse=True)
                return valid_recommendations

            # Если ничего не прошло валидацию — пробуем снова
            if attempt < max_retries - 1:
                print(f"LLM match attempt {attempt + 1}: no valid professions, retrying...")
                continue

            raise ValueError("No valid professions in LLM response")

        except ValueError as e:
            last_error = e
            print(f"LLM match retry {attempt + 1}/{max_retries}: {e}")
            continue
        except APIStatusError as e:
            if e.status_code == 429:
                print(f"LLM match all models rate-limited: {e}")
            else:
                print(f"LLM match error: {e}")
            raise
        except Exception as e:
            print(f"LLM match error: {e}")
            raise

    # Если все попытки не удались — возвращаем fallback
    print(f"LLM match failed after {max_retries} retries, returning fallback")
    return [{"profession": p["name"], "score": 50, "reason": ""} for p in professions_data[:5]]
