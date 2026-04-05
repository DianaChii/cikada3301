// Конфигурация
const API_URL = 'https://api.badipro.ru:8000'; // Замените на ваш URL

// Предотвращение кэширования страницы
if (window.performance && window.performance.navigation.type === window.performance.navigation.TYPE_BACK_FORWARD) {
    window.location.reload();
}

let telegramUser = null;
let currentUser = null;
let testAnswers = [];
let currentQuestion = 0;
let testQuestions = [];
let testQuestionsLoaded = false;
let isTestSubmitting = false; // предотвращает повторные клики

// Индивидуальный тест
let personalQuestions = [];
let personalAnswers = [];
let personalQuestionIndex = 0;
let mainTestAnswers = []; // ответы основного теста для LLM
let isPersonalSubmitting = false;

// Отслеживаем, откуда открыли детали профессии
let previousSection = null;

// Telegram Web App объект
var tg;

// Переключить неактивное состояние аватарки
function setAvatarDisabled(disabled) {
    const btn = document.getElementById('avatarBtn');
    if (disabled) {
        btn.classList.add('disabled');
        btn.onclick = null;
    } else {
        btn.classList.remove('disabled');
        btn.onclick = showProfile;
    }
}

// Загрузка страницы
document.addEventListener('DOMContentLoaded', async () => {
    tg = window.Telegram.WebApp;
    tg.ready();
    tg.expand();
    tg.disableVerticalSwipes();

    // Закрытие приложения
    tg.onEvent('mainButtonClicked', () => {
        tg.close();
    });

    // Автоформатирование даты при вводе
    const birthDateInput = document.getElementById('birthDate');
    if (birthDateInput) {
        birthDateInput.addEventListener('input', function(e) {
            let value = e.target.value.replace(/\D/g, ''); // только цифры
            if (value.length > 8) value = value.substring(0, 8);

            if (value.length >= 2) {
                value = value.substring(0, 2) + '.' + value.substring(2);
            }
            if (value.length >= 5) {
                value = value.substring(0, 5) + '.' + value.substring(5);
            }

            e.target.value = value;
        });
    }

    telegramUser = tg.initDataUnsafe?.user;

    if (!telegramUser) {
        // Пробуем получить из URL параметров (для десктопа)
        const urlParams = new URLSearchParams(window.location.search);
        const tgUserParam = urlParams.get('tgUser');
        if (tgUserParam) {
            try {
                telegramUser = JSON.parse(decodeURIComponent(tgUserParam));
            } catch (e) {
                console.error('Error parsing tgUser param:', e);
            }
        }
    }

    if (telegramUser) {
        await checkUser();
    } else {
        // Без данных Telegram — показываем лендинг
        document.getElementById('loadingScreen').style.display = 'none';
        document.getElementById('landingScreen').style.display = 'flex';
    }

    // Загружаем вопросы заранее
    await loadQuestions();
});

// Загрузка вопросов с сервера
async function loadQuestions() {
    try {
        const response = await fetch(`${API_URL}/questions`, {
            method: 'GET',
            mode: 'cors',
            headers: {
                'Accept': 'application/json'
            }
        });
        if (response.ok) {
            testQuestions = await response.json();
            testQuestionsLoaded = testQuestions.length > 0;
        } else {
            console.warn('Questions endpoint returned:', response.status);
            testQuestionsLoaded = false;
        }
    } catch (error) {
        console.warn('Questions not available:', error.message);
        testQuestionsLoaded = false;
    }
}

// Проверка пользователя
async function checkUser() {
    try {
        document.getElementById('loadingScreen').style.display = 'none';

        console.log(`${API_URL}/users/by-telegram/${telegramUser.id}`);
        const response = await fetch(`${API_URL}/users/by-telegram/${telegramUser.id}`);

        if (response.status === 404) {
            // Пользователь не зарегистрирован — показываем лендинг, аватарку скрываем
            document.getElementById('landingScreen').style.display = 'flex';
            document.getElementById('avatarBtn').style.display = 'none';
        } else if (response.ok) {
            currentUser = await response.json();
            showMainMenu();
            // Показываем аватарку только для зарегистрированных
            if (telegramUser.photo_url) {
                document.getElementById('userAvatar').src = telegramUser.photo_url;
                document.getElementById('userAvatar').style.display = 'block';
                document.getElementById('avatarPlaceholder').style.display = 'none';
            } else {
                document.getElementById('userAvatar').style.display = 'none';
                document.getElementById('avatarPlaceholder').style.display = 'block';
            }
            document.getElementById('avatarBtn').style.display = 'flex';
            // Показываем кнопку админ-панели для админов
            if (currentUser.is_admin) {
                document.getElementById('adminPanelBtn').style.display = 'block';
            } else {
                document.getElementById('adminPanelBtn').style.display = 'none';
            }
        } else {
            throw new Error('Ошибка сервера');
        }
    } catch (error) {
        console.error('Error:', error);
        document.getElementById('loadingScreen').style.display = 'none';
        showStatus('error', 'Ошибка подключения к серверу');
    }
}

// Показать статус
function showStatus(type, message) {
    if (type === 'error') {
        tg.showAlert(message);
    }
}

// Показать форму регистрации
function showRegistrationForm() {
    document.getElementById('landingScreen').style.display = 'none';
    document.getElementById('registrationForm').style.display = 'flex';
    document.getElementById('mainMenu').style.display = 'none';
}

// Регистрация пользователя
async function registerUser() {
    const fullName = document.getElementById('fullName').value.trim();
    let birthDate = document.getElementById('birthDate').value.trim();
    const phone = document.getElementById('phone').value.trim();
    const email = document.getElementById('email').value.trim();

    if (!fullName) {
        tg.showAlert('Пожалуйста, введите ФИО');
        return;
    }

    if (!birthDate) {
        tg.showAlert('Пожалуйста, введите дату рождения');
        return;
    }

    // Автоформатирование: добавляем точки если пользователь ввёл только цифры
    if (!birthDate.includes('.') && birthDate.length === 8) {
        birthDate = `${birthDate.substring(0, 2)}.${birthDate.substring(2, 4)}.${birthDate.substring(4, 8)}`;
    }

    // Парсим дату в формате ДД.ММ.ГГГГ
    let birthDateParts = birthDate.replace(/[.\-\/]/g, '.').split('.');
    if (birthDateParts.length !== 3) {
        tg.showAlert('Введите дату в формате ДД.ММ.ГГГГ');
        return;
    }

    const day = parseInt(birthDateParts[0], 10);
    const month = parseInt(birthDateParts[1], 10) - 1;
    const year = parseInt(birthDateParts[2], 10);

    if (isNaN(day) || isNaN(month) || isNaN(year) || day < 1 || day > 31 || month < 0 || month > 11 || year < 1920 || year > 2012) {
        tg.showAlert('Введите корректную дату рождения (ДД.ММ.ГГГГ)');
        return;
    }

    const birthDateObj = new Date(year, month, day);
    if (birthDateObj.getDate() !== day || birthDateObj.getMonth() !== month || birthDateObj.getFullYear() !== year) {
        tg.showAlert('Некорректная дата. Проверьте правильность ввода');
        return;
    }

    const today = new Date();
    let age = today.getFullYear() - birthDateObj.getFullYear();
    const monthDiff = today.getMonth() - birthDateObj.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDateObj.getDate())) {
        age--;
    }

    if (age < 14 || age > 100) {
        tg.showAlert('Возраст должен быть от 14 до 100 лет');
        return;
    }

    if (!phone) {
        tg.showAlert('Пожалуйста, введите номер телефона');
        return;
    }

    if (!email) {
        tg.showAlert('Пожалуйста, введите электронную почту');
        return;
    }

    // Валидация email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        tg.showAlert('Пожалуйста, введите корректный email');
        return;
    }

    try {
        showStatus('loading', 'Регистрация...');

        const response = await fetch(`${API_URL}/users`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                telegram_id: telegramUser.id,
                full_name: fullName,
                birth_date: birthDateObj.toISOString(),
                phone: phone,
                email: email,
                age: age,
                education_level: 'student'
            })
        });

        if (response.ok) {
            currentUser = await response.json();
            clearFormInputs();
            tg.showAlert('Регистрация успешна! 🎉');
            showMainMenu();
            // Показываем аватарку после регистрации
            if (telegramUser.photo_url) {
                document.getElementById('userAvatar').src = telegramUser.photo_url;
                document.getElementById('userAvatar').style.display = 'block';
                document.getElementById('avatarPlaceholder').style.display = 'none';
            } else {
                document.getElementById('userAvatar').style.display = 'none';
                document.getElementById('avatarPlaceholder').style.display = 'block';
            }
            document.getElementById('avatarBtn').style.display = 'flex';
        } else {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.detail || 'Ошибка регистрации');
        }
    } catch (error) {
        console.error('Error:', error);
        tg.showAlert('Ошибка при регистрации');
    }
}

// Показать главное меню
function showMainMenu() {
    // Разблокируем аватарку
    setAvatarDisabled(false);

    document.getElementById('registrationForm').style.display = 'none';
    document.getElementById('landingScreen').style.display = 'none';
    document.getElementById('mainMenu').style.display = 'flex';
    document.getElementById('recommendations').style.display = 'none';
    document.getElementById('test').style.display = 'none';
    document.getElementById('profile').style.display = 'none';
    document.getElementById('professions').style.display = 'none';
    document.getElementById('personalTest').style.display = 'none';
    document.getElementById('professionDetail').style.display = 'none';
    document.getElementById('courses').style.display = 'none';
    previousSection = null;

    const hasCompleted = currentUser?.test_completed || false;

    if (hasCompleted) {
        // Показываем лучшую профессию
        document.getElementById('heroSection').style.display = 'none';
        document.getElementById('heroSectionCompleted').style.display = 'flex';
        document.getElementById('postTestSection').style.display = 'block';
        loadTopProfession();
    } else {
        // Показываем кнопку "Пройти тест"
        document.getElementById('heroSection').style.display = 'flex';
        document.getElementById('heroSectionCompleted').style.display = 'none';
        document.getElementById('postTestSection').style.display = 'none';
    }
}

// Загрузить лучшую профессию
async function loadTopProfession() {
    try {
        const response = await fetch(`${API_URL}/users/${currentUser.id}/recommendations`);
        if (response.ok) {
            const recs = await response.json();
            if (recs.length > 0) {
                document.getElementById('topProfessionName').textContent = recs[0].profession;
                document.getElementById('topProfessionScore').textContent = recs[0].score + '%';
            } else {
                document.getElementById('topProfessionName').textContent = '—';
                document.getElementById('topProfessionScore').textContent = '0%';
            }
        }
    } catch (error) {
        console.error('Error loading top profession:', error);
    }
}

// Получить рекомендации
async function getRecommendations() {
    try {
        showStatus('loading', 'Загружаем рекомендации...');
        
        const response = await fetch(`${API_URL}/users/${currentUser.id}/recommendations`);
        const recommendations = await response.json();
        
        const recommendationsList = document.getElementById('recommendationsList');
        recommendationsList.innerHTML = '';
        
        if (recommendations.length === 0) {
            recommendationsList.innerHTML = '<div class="status-card">Пока нет рекомендаций. Пройдите тест!</div>';
        } else {
            recommendations.forEach(rec => {
                const card = document.createElement('div');
                card.className = 'recommendation-card fade-in';
                card.onclick = () => showProfessionDetail(rec);
                card.innerHTML = `
                    <div class="profession-name">${rec.profession}</div>
                    <div class="profession-score">Совпадение: ${rec.score}%</div>
                    ${rec.description ? `<div class="profession-desc">${rec.description}</div>` : ''}
                `;
                recommendationsList.appendChild(card);
            });
        }
        
        document.getElementById('recommendations').style.display = 'block';
        document.getElementById('statusCard').style.display = 'none';
        document.getElementById('mainMenu').style.display = 'none';
        
    } catch (error) {
        console.error('Error:', error);
        tg.showAlert('Ошибка при загрузке рекомендаций');
    }
}

// Начать тест
function startTest() {
    if (!testQuestionsLoaded) {
        tg.showAlert('Вопросы не загружены. Проверьте подключение к серверу и попробуйте снова.');
        return;
    }

    // Сброс флага при новом тесте
    isTestSubmitting = false;

    const testCompleted = currentUser.test_completed || false;
    const canRetake = currentUser.can_retake_test !== false;

    if (testCompleted) {
        if (!canRetake) {
            tg.showAlert('Вы уже прошли тест и не можете пройти его повторно. Обратитесь к администратору.');
            return;
        }
        // Показываем модальное окно подтверждения
        showRetakeModal();
    } else {
        testAnswers = [];
        currentQuestion = 0;
        showQuestion();
    }
}

// Показать модальное окно подтверждения
function showRetakeModal() {
    document.getElementById('retakeModal').style.display = 'flex';
}

// Закрыть модальное окно
function closeRetakeModal() {
    document.getElementById('retakeModal').style.display = 'none';
}

// Подтвердить перепрохождение
function confirmRetake() {
    closeRetakeModal();
    currentUser.test_completed = false;
    testAnswers = [];
    currentQuestion = 0;
    isTestSubmitting = false;
    showQuestion();
}

function showQuestion() {
    if (currentQuestion >= testQuestions.length) {
        return; // submitTest вызывается из answerQuestion
    }

    // Блокируем аватарку во время теста
    setAvatarDisabled(true);

    const question = testQuestions[currentQuestion];
    const progress = ((currentQuestion + 1) / testQuestions.length) * 100;

    const testContent = document.getElementById('testContent');
    testContent.innerHTML = `
        <div class="progress-bar">
            <div class="progress-fill" style="width: ${progress}%"></div>
        </div>
        <div class="question-counter">Вопрос ${currentQuestion + 1} из ${testQuestions.length}</div>
        <div class="question-card fade-in">
            <div class="question-text">${question.text}</div>
            ${question.options.map((option, index) => `
                <button class="option-btn" onclick="answerQuestion('${option.id}')">
                    ${option.text}
                </button>
            `).join('')}
        </div>
    `;

    document.getElementById('test').style.display = 'block';
    document.getElementById('mainMenu').style.display = 'none';
    document.getElementById('recommendations').style.display = 'none';
    document.getElementById('personalTest').style.display = 'none';
}

function answerQuestion(optionId) {
    if (isTestSubmitting) return; // предотвращаем повторные клики

    testAnswers.push({
        question_index: currentQuestion,
        answer: optionId
    });
    currentQuestion++;

    // Если это последний вопрос — сразу показываем лоадер
    if (currentQuestion >= testQuestions.length) {
        isTestSubmitting = true;
        const testContent = document.getElementById('testContent');
        testContent.innerHTML = `
            <div class="loader-container">
                <div class="loader"></div>
                <p>Сохраняем результаты...</p>
            </div>
        `;
        submitTest();
    } else {
        showQuestion();
    }
}

async function submitTest() {
    try {
        // Сохраняем ответы основного теста для LLM
        mainTestAnswers = testAnswers.map((item) => {
            const question = testQuestions[item.question_index];
            const option = question?.options[item.answer];
            return {
                question_id: question?.id || '',
                question: question?.text || '',
                answer: option?.text || String(item.answer)
            };
        });

        const response = await fetch(`${API_URL}/users/${currentUser.id}/test-results`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                user_id: currentUser.id,
                answers: testAnswers.map((item, idx) => {
                    const question = testQuestions[item.question_index];
                    const option = question?.options[item.answer];
                    return {
                        question_index: idx,
                        question_id: question?.id || '',
                        answer: option?.id || '',
                        answer_order: idx
                    };
                }),
                questions_count: testQuestions.length,
                completed_at: new Date().toISOString()
            })
        });

        if (response.ok) {
            showStatus('success', 'Основной тест завершен! 🎉');
            // Сбрасываем флаг основного теста
            isTestSubmitting = false;
            setTimeout(() => {
                // Обновляем статус пользователя
                currentUser.test_completed = true;
                showMainMenu();
                startPersonalTest();
            }, 1500);
        } else {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.detail || 'Ошибка сохранения результатов');
        }
    } catch (error) {
        console.error('Error:', error);
        showStatus('error', 'Ошибка при обработке теста');
    }
}

// Показать профиль
async function showProfile() {
    // Не открываем профиль во время теста
    if (isTestSubmitting || isPersonalSubmitting) {
        tg.showAlert('Профиль недоступен во время прохождения теста');
        return;
    }

    // Скрываем ВСЕ секции перед показом профиля
    document.getElementById('recommendations').style.display = 'none';
    document.getElementById('personalTest').style.display = 'none';
    document.getElementById('professions').style.display = 'none';
    document.getElementById('test').style.display = 'none';
    document.getElementById('mainMenu').style.display = 'none';
    document.getElementById('professionDetail').style.display = 'none';
    document.getElementById('landingScreen').style.display = 'none';

    try {
        const response = await fetch(`${API_URL}/users/by-telegram/${telegramUser.id}`);
        const user = await response.json();

        const profileContent = document.getElementById('profileContent');
        const avatarSrc = telegramUser.photo_url || 'img/user_avatar.svg';
        profileContent.innerHTML = `
            <div class="profile-card fade-in">
                <img src="${avatarSrc}" alt="Avatar" class="profile-avatar">
                <h3>${user.full_name || telegramUser.first_name || 'Пользователь'}</h3>
                <p>Telegram ID: ${telegramUser.id}</p>
                <p>Дата рождения: ${user.birth_date ? new Date(user.birth_date).toLocaleDateString() : 'Не указана'}</p>
                <p>Телефон: ${user.phone || 'Не указан'}</p>
                <p>Email: ${user.email || 'Не указан'}</p>
                <p>Возраст: ${user.age || 'Не указан'} лет</p>
                <p>Тест пройден: ${(user.test_completed ? true : false) ? '✅ Да' : '❌ Нет'}</p>
                <p>Можно перепройти: ${(user.can_retake_test !== false) ? '✅ Да' : '❌ Нет'}</p>
                <p>Дата регистрации: ${user.created_at ? new Date(user.created_at).toLocaleDateString() : 'Не указана'}</p>
            </div>
        `;

        document.getElementById('profile').style.display = 'block';
        document.getElementById('mainMenu').style.display = 'none';

    } catch (error) {
        console.error('Error:', error);
        tg.showAlert('Ошибка при загрузке профиля');
    }
}

// ============================================
// ИНДИВИДУАЛЬНЫЙ ТЕСТ (LLM)
// ============================================

async function startPersonalTest() {
    try {
        // Блокируем аватарку во время индивидуального теста
        setAvatarDisabled(true);

        document.getElementById('test').style.display = 'none';
        document.getElementById('mainMenu').style.display = 'none';
        document.getElementById('professions').style.display = 'none';
        document.getElementById('personalTest').style.display = 'block';

        const content = document.getElementById('personalTestContent');
        content.innerHTML = `
            <div class="loader-container">
                <div class="loader"></div>
                <p>✨ Генерируем персональные вопросы...</p>
            </div>
        `;

        const response = await fetch(`${API_URL}/users/${currentUser.id}/generate-personal-questions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user_id: currentUser.id,
                main_answers: mainTestAnswers,
                age: currentUser.age
            })
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.detail || 'Сервис ИИ временно недоступен');
        }

        const data = await response.json();
        personalQuestions = data.questions || [];
        personalAnswers = [];
        personalQuestionIndex = 0;
        isPersonalSubmitting = false;

        if (personalQuestions.length === 0) {
            showRecommendations();
            return;
        }

        showPersonalQuestion();

    } catch (error) {
        console.error('Error:', error);
        showLLMError('personalTestContent', 'startPersonalTest()');
    }
}

function showPersonalQuestion() {
    if (personalQuestionIndex >= personalQuestions.length) {
        submitPersonalTest();
        return;
    }

    const question = personalQuestions[personalQuestionIndex];
    const progress = ((personalQuestionIndex + 1) / personalQuestions.length) * 100;

    const content = document.getElementById('personalTestContent');
    content.innerHTML = `
        <div class="progress-bar">
            <div class="progress-fill" style="width: ${progress}%"></div>
        </div>
        <div class="question-counter">Персональный вопрос ${personalQuestionIndex + 1} из ${personalQuestions.length}</div>
        <div class="question-card fade-in">
            <div class="question-text">${question.text}</div>
            ${question.options.map((option, index) => {
                const text = typeof option === 'string' ? option : (option.text || option);
                return `<button class="option-btn" onclick="answerPersonalQuestion(${index})">${text}</button>`;
            }).join('')}
        </div>
    `;
}

function answerPersonalQuestion(optionIndex) {
    if (isPersonalSubmitting) return;

    const question = personalQuestions[personalQuestionIndex];
    personalAnswers.push({
        question_id: question.id,
        question: question.text,
        answer: question.options[optionIndex]
    });
    personalQuestionIndex++;

    if (personalQuestionIndex >= personalQuestions.length) {
        isPersonalSubmitting = true;
        const content = document.getElementById('personalTestContent');
        content.innerHTML = `
            <div class="loader-container">
                <div class="loader"></div>
                <p>🎯 Подбираем профессии...</p>
            </div>
        `;
        submitPersonalTest();
    } else {
        showPersonalQuestion();
    }
}

async function submitPersonalTest() {
    try {
        const allAnswers = [...mainTestAnswers, ...personalAnswers];

        const response = await fetch(`${API_URL}/users/${currentUser.id}/get-recommendations`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user_id: currentUser.id,
                main_answers: allAnswers,
                age: currentUser.age
            })
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.detail || 'Сервис ИИ временно недоступен');
        }

        const recommendations = await response.json();
        // Сбрасываем флаг индивидуального теста
        isPersonalSubmitting = false;
        displayRecommendations(recommendations);

    } catch (error) {
        console.error('Error:', error);
        isPersonalSubmitting = false;
        showLLMError('personalTestContent', 'submitPersonalTest()');
    }
}

// ============================================
// РЕКОМЕНДАЦИИ
// ============================================

async function getRecommendations() {
    try {
        document.getElementById('mainMenu').style.display = 'none';
        document.getElementById('recommendations').style.display = 'block';

        const content = document.getElementById('recommendationsList');
        content.innerHTML = `
            <div class="loader-container">
                <div class="loader"></div>
                <p>🎯 Загружаем рекомендации...</p>
            </div>
        `;

        // Получаем сохранённые рекомендации из БД (без LLM)
        const response = await fetch(`${API_URL}/users/${currentUser.id}/recommendations`);

        if (response.ok) {
            const recommendations = await response.json();
            displayRecommendations(recommendations);
            return;
        }

        // Если нет сохранённых — показываем заглушку
        content.innerHTML = '<div class="profile-card"><p>Пока нет рекомендаций. Пройдите тест!</p></div>';

    } catch (error) {
        console.error('Error:', error);
        tg.showAlert('Ошибка при загрузке рекомендаций');
        backToMenu();
    }
}

function displayRecommendations(recommendations) {
    const list = document.getElementById('recommendationsList');
    list.innerHTML = '';

    if (!recommendations || recommendations.length === 0) {
        list.innerHTML = '<div class="profile-card"><p>Пока нет рекомендаций. Пройдите тест!</p></div>';
        return;
    }

    recommendations.forEach((rec, index) => {
        const card = document.createElement('div');
        card.className = 'rec-card fade-in';
        card.onclick = () => showProfessionDetail(rec);

        const score = rec.score || 0;
        card.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <div class="profession-name">${index + 1}. ${rec.profession}</div>
                <div class="profession-score">${score}%</div>
            </div>
            <div class="rec-score-bar">
                <div class="rec-score-fill" style="width: ${score}%"></div>
            </div>
            ${rec.reason ? `<div class="rec-reason">💡 ${rec.reason}</div>` : ''}
        `;
        list.appendChild(card);
    });

    document.getElementById('personalTest').style.display = 'none';
    document.getElementById('recommendations').style.display = 'block';
    document.getElementById('mainMenu').style.display = 'none';
}

// ============================================
// ДЕТАЛИ ПРОФЕССИИ
// ============================================

async function showProfessionDetail(rec, showVacancyBtn = true) {
    try {
        // Определяем, откуда пришли
        if (document.getElementById('recommendations').style.display === 'block') {
            previousSection = 'recommendations';
        } else if (document.getElementById('professions').style.display === 'block') {
            previousSection = 'professions';
        } else {
            previousSection = 'recommendations'; // по умолчанию
        }

        // Скрываем ВСЕ секции
        document.getElementById('recommendations').style.display = 'none';
        document.getElementById('personalTest').style.display = 'none';
        document.getElementById('professions').style.display = 'none';
        document.getElementById('test').style.display = 'none';
        document.getElementById('profile').style.display = 'none';
        document.getElementById('mainMenu').style.display = 'none';
        document.getElementById('professionDetail').style.display = 'block';

        const content = document.getElementById('professionDetailContent');
        const title = document.getElementById('professionDetailTitle');
        title.textContent = `📋 ${rec.profession || rec.name}`;

        content.innerHTML = `
            <div class="loader-container">
                <div class="loader"></div>
                <p>Загружаем детали...</p>
            </div>
        `;

        let profId = rec.profession_id;

        // Если нет profession_id — ищем по имени
        if (!profId) {
            const professionsResp = await fetch(`${API_URL}/professions`);
            const professions = await professionsResp.json();
            const matchedProf = professions.find(p =>
                p.name === rec.profession || p.name === rec.name
            );
            profId = matchedProf?.id;
        }

        if (!profId) {
            content.innerHTML = `<div class="profile-card"><p>Информация о профессии не найдена</p></div>`;
            return;
        }

        const detailResp = await fetch(`${API_URL}/professions/${profId}`);
        const detail = await detailResp.json();

        let html = '';

        if (detail.description) {
            html += `
                <div class="detail-section">
                    <h3>📝 Описание</h3>
                    <p>${detail.description}</p>
                </div>
            `;
        }

        if (detail.min_age) {
            html += `
                <div class="detail-section">
                    <h3>📊 Информация</h3>
                    <div class="detail-item">
                        <span>Минимальный возраст:</span>
                        <span class="detail-badge">${detail.min_age}+ лет</span>
                    </div>
                    ${detail.category ? `<div class="detail-item"><span>Категория:</span><span class="detail-badge">${detail.category}</span></div>` : ''}
                </div>
            `;
        }

        if (detail.requirements && detail.requirements.length > 0) {
            html += `
                <div class="detail-section">
                    <h3>✅ Требования к кандидату</h3>
                    ${detail.requirements.map(r => `<div class="detail-item">${cleanBullet(r)}</div>`).join('')}
                </div>
            `;
        }

        if (detail.courses && detail.courses.length > 0) {
            html += `
                <div class="detail-section courses-section">
                    <h3>📚 Рекомендуемые курсы</h3>
                    ${detail.courses.map(c => `
                        <div class="course-card-mini">
                            <h5>${c.name}</h5>
                            <p>${c.description || ''}</p>
                            <div class="course-meta">
                                ${c.provider_name ? `<span>🏫 ${c.provider_name}</span>` : ''}
                                ${c.duration ? `<span>⏱ ${c.duration} мес.</span>` : ''}
                            </div>
                            <div style="display: flex; gap: 8px; align-items: center;">
                                ${c.url ? `<a href="${c.url}" target="_blank" class="course-btn">Перейти к курсу</a>` : ''}
                                <button class="course-enroll-btn" onclick="enrollToCourse('${currentUser.id}', '${c.id}')">Записаться</button>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
        }

        if (detail.skills && detail.skills.length > 0) {
            html += `
                <div class="detail-section">
                    <h3>🔧 Должностные обязанности</h3>
                    ${detail.skills.map(s => `<div class="detail-item">${cleanBullet(s)}</div>`).join('')}
                </div>
            `;
        }

        if (showVacancyBtn) {
            html += `
                <button class="vacancy-btn" onclick="searchVacancies('${encodeURIComponent(detail.name)}')">
                    🔍 Искать вакансии
                </button>
            `;
        }

        content.innerHTML = html;

    } catch (error) {
        console.error('Error:', error);
        document.getElementById('professionDetailContent').innerHTML =
            '<div class="profile-card"><p>Ошибка при загрузке деталей</p></div>';
    }
}

function searchVacancies(professionName) {
    const decoded = decodeURIComponent(professionName);
    const hhUrl = `https://hh.ru/search/vacancy?text=${encodeURIComponent(decoded)}&area=1`;
    window.open(hhUrl, '_blank');
}

function backToRecommendations() {
    document.getElementById('professionDetail').style.display = 'none';

    // Возвращаемся туда, откуда пришли
    if (previousSection === 'professions') {
        document.getElementById('professions').style.display = 'block';
    } else {
        document.getElementById('recommendations').style.display = 'block';
    }
    previousSection = null;
}

// Очистить маркеры из начала строки (•, -, –, *, цифры с точкой)
function cleanBullet(text) {
    return text.replace(/^[\s•\-\–\*]+|^[\d]+[\.\)\-]\s*/, '').trim();
}

// Показать все профессии
async function showProfessions() {
    try {
        const response = await fetch(`${API_URL}/professions`);
        const professions = await response.json();

        const professionsList = document.getElementById('professionsList');
        professionsList.innerHTML = '';

        professions.forEach(prof => {
            const card = document.createElement('div');
            card.className = 'rec-card fade-in';
            card.onclick = () => showProfessionDetail({ name: prof.name, profession: prof.name }, false);
            card.innerHTML = `
                <div class="profession-name">${prof.name}</div>
                <div class="profession-desc">${prof.description || 'Нажмите для подробностей'}</div>
            `;
            professionsList.appendChild(card);
        });

        document.getElementById('professions').style.display = 'block';
        document.getElementById('mainMenu').style.display = 'none';

    } catch (error) {
        console.error('Error:', error);
        tg.showAlert('Ошибка при загрузке профессий');
    }
}

// Вернуться в меню
function backToMenu() {
    // Очищаем формы чтобы избежать предупреждения о несохранённых изменениях
    clearFormInputs();
    showMainMenu();
}

// Показать курсы (только записанные пользователем)
async function showCourses() {
    try {
        document.getElementById('mainMenu').style.display = 'none';
        document.getElementById('courses').style.display = 'block';

        const list = document.getElementById('coursesList');
        list.innerHTML = `
            <div class="loader-container">
                <div class="loader"></div>
                <p>Загружаем курсы...</p>
            </div>
        `;

        const response = await fetch(`${API_URL}/users/${currentUser.id}/my-courses`);
        if (!response.ok) throw new Error('Failed to load user courses');

        const userCourses = await response.json();
        list.innerHTML = '';

        if (userCourses.length === 0) {
            list.innerHTML = `
                <div class="profile-card" style="text-align: center; padding: 40px 20px;">
                    <div style="font-size: 64px; margin-bottom: 16px;">📚</div>
                    <h3>Вы ещё не записаны на курсы</h3>
                    <p style="color: var(--hint); margin: 12px 0 24px;">
                        Откройте профессию и запишитесь на рекомендуемые курсы
                    </p>
                    <button class="btn-primary-large" onclick="backToMenu()">← Назад</button>
                </div>
            `;
            return;
        }

        const statusColors = {
            'in_progress': '#2196F3',
            'completed': '#4CAF50',
            'cancelled': '#F44336'
        };

        userCourses.forEach(uc => {
            const card = document.createElement('div');
            card.className = 'course-card fade-in';
            const color = statusColors[uc.status] || '#999';

            card.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6px;">
                    <h4>${uc.name}</h4>
                    <span class="status-badge" style="background: ${color}; color: #fff; padding: 4px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; white-space: nowrap;">
                        ${uc.status_icon} ${uc.status_label}
                    </span>
                </div>
                <p>${uc.description || ''}</p>
                <div class="course-meta">
                    ${uc.provider_name ? `<span>🏫 ${uc.provider_name}</span>` : ''}
                    ${uc.duration ? `<span>⏱ ${uc.duration} мес.</span>` : ''}
                </div>
                ${uc.url ? `<a href="${uc.url}" target="_blank" class="course-btn">Перейти к курсу</a>` : ''}
                <div style="margin-top: 10px; display: flex; gap: 8px;">
                    ${uc.status !== 'completed' ? `<button class="course-status-btn btn-complete" onclick="updateCourseStatus('${uc.id}', 'completed')">✅ Завершён</button>` : ''}
                    ${uc.status !== 'cancelled' ? `<button class="course-status-btn btn-cancel" onclick="updateCourseStatus('${uc.id}', 'cancelled')">❌ Отменить</button>` : ''}
                    ${uc.status === 'cancelled' ? `<button class="course-status-btn btn-resume" onclick="updateCourseStatus('${uc.id}', 'in_progress')">🔄 Возобновить</button>` : ''}
                </div>
            `;
            list.appendChild(card);
        });

    } catch (error) {
        console.error('Error:', error);
        document.getElementById('coursesList').innerHTML =
            '<div class="profile-card"><p>Ошибка при загрузке курсов</p></div>';
    }
}

// Обновить статус курса
function updateCourseStatus(enrollmentId, status) {
    const messages = {
        'completed': 'Отметить курс как завершённый?',
        'cancelled': 'Отменить прохождение курса?',
        'in_progress': 'Возобновить прохождение курса?'
    };
    const message = messages[status] || 'Подтвердите действие';

    tg.showConfirm(message, async function(confirmed) {
        if (!confirmed) return;
        try {
            const response = await fetch(`${API_URL}/users/${currentUser.id}/courses/${enrollmentId}/status?status=${status}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' }
            });
            if (!response.ok) throw new Error('Failed to update status');
            showCourses();
        } catch (error) {
            console.error('Error:', error);
            tg.showAlert('Ошибка при обновлении статуса');
        }
    });
}

// Записаться на курс
function enrollToCourse(userId, courseId) {
    tg.showConfirm('Вы уверены, что хотите записаться на этот курс?', async function(confirmed) {
        if (!confirmed) return;
        try {
            const response = await fetch(`${API_URL}/users/${currentUser.id}/courses/${courseId}/enroll`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            if (!response.ok) throw new Error('Failed to enroll');
            const data = await response.json();
            if (data.message === 'Already enrolled') {
                tg.showAlert('Вы уже записаны на этот курс');
            } else {
                tg.showAlert('Вы записаны на курс! 🎉');
            }
        } catch (error) {
            console.error('Error:', error);
            tg.showAlert('Ошибка при записи на курс');
        }
    });
}

// Очистить все формы
function clearFormInputs() {
    document.querySelectorAll('input, select, textarea').forEach(el => {
        if (el.type !== 'hidden' && el.id !== 'age') {
            el.value = '';
        }
    });
}

// Показать ошибку LLM с кнопкой повтора
function showLLMError(containerId, retryFnName) {
    const content = document.getElementById(containerId);
    // Убираем скобки если переданы с ними
    const fnName = retryFnName.replace('()', '');

    content.innerHTML = `
        <div class="profile-card" style="text-align: center; padding: 40px 20px;">
            <div style="font-size: 64px; margin-bottom: 16px;">⚠️</div>
            <h3>ИИ временно недоступен</h3>
            <p style="color: var(--hint); margin: 12px 0 24px;">
                Не удалось получить результаты.<br>Повторите попытку позже.
            </p>
            <button class="btn-primary-large" id="llmRetryBtn">
                🔄 Попробовать ещё раз
            </button>
            <button class="btn btn-secondary" onclick="backToMenu()" style="width: 100%; margin-top: 10px;">
                ← Вернуться в меню
            </button>
        </div>
    `;

    const retryBtn = document.getElementById('llmRetryBtn');
    retryBtn.onclick = function() {
        // Блокируем кнопку сразу после первого клика
        this.disabled = true;
        this.style.opacity = '0.5';
        this.style.pointerEvents = 'none';
        this.textContent = 'Загрузка...';

        // Вызываем функцию повтора
        if (typeof window[fnName] === 'function') {
            window[fnName]();
        }
    };
}